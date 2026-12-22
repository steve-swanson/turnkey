import { msg } from "./i18n.mjs";
// Only the thread and project metadata needed by the deck reaches the view.
export const ref = (env, id) => env + "/" + id;
const stamp = (x) => Date.parse(x) || 0;
export const byTime = (a, b) => b.time - a.time || a.key.localeCompare(b.key);
export const bySend = (a, b) => b.sent - a.sent || b.key.localeCompare(a.key);
export const isLive = (t) => ["LIVE", "WAIT", "QUEUE"].includes(t.state);
export const urgent = (t) => ["INPUT", "ALLOW", "FAILED"].includes(t.state);
// Keep live requests visible until answered. Viewing or settling a failure acknowledges it.
export function attentionState(t) {
	if (!t.online || t.sleeping) return;
	if (t.state === "INPUT" || t.state === "ALLOW") return t.state;
	if (!t.settled && ((t.state === "FAILED" && t.unseen) || t.failed)) return "FAILED";
}
export const ready = (t) => t.state === "DONE" && t.unseen;
const priority = {
	INPUT: 0,
	ALLOW: 0,
	FAILED: 1,
	LIVE: 2,
	WAIT: 3,
	QUEUE: 4,
	DONE: 5,
	STOP: 6,
	IDLE: 7,
	OFFLINE: 8,
};
export const byState = (a, b) => priority[a.state] - priority[b.state] || byTime(a, b);
const pinOrder = (a, b) =>
	a.pin && b.pin
		? a.pin < b.pin
			? -1
			: a.pin > b.pin
				? 1
				: a.key.localeCompare(b.key)
		: a.pin
			? -1
			: b.pin
				? 1
				: b.pinned - a.pinned;
const sanitize = (s) =>
	String(s || "")
		.replace(/\p{Cc}/gu, " ")
		.trim();
function thread(t, m, p, now) {
	const completed = stamp(t.latestRunCompletedAt),
		visited = stamp(t.lastVisitedAt),
		start = stamp(t.activityRunStartedAt || t.latestRunStartedAt || t.latestRunRequestedAt);
	const live = t.activityRunStatus || t.status,
		req = t.pendingRuntimeRequest;
	const parked = t.pendingBackgroundTasks?.some((x) => x.awaited || x.kind === "subagent" || x.kind === "background_task");
	const question = req || t.pendingGuestMessageCount > 0;
	let state = question
		? req && req.kind !== "user_input" && req.kind !== "auth_refresh"
			? "ALLOW"
			: "INPUT"
		: live === "failed"
			? "FAILED"
			: t.blockedOnThreadWait || live === "waiting"
				? "WAIT"
				: ["preparing", "starting", "running"].includes(live)
					? "LIVE"
					: live === "queued"
						? "QUEUE"
						: parked || t.runningSubagentCount
							? "WAIT"
							: live === "completed"
								? "DONE"
								: ["interrupted", "cancelled"].includes(live)
									? "STOP"
									: "IDLE";
	const time =
		(question ? stamp(req?.createdAt) : ["LIVE", "WAIT", "QUEUE"].includes(state) ? start : completed) || stamp(t.updatedAt);
	const settled = t.settledOverride === "settled";
	const sleeping = stamp(t.snoozedUntil) > now && !question && !(state === "FAILED" && time > stamp(t.snoozedAt));
	const sent =
		stamp(t.latestUserAuthoredMessageAt === undefined ? t.latestUserMessageAt : t.latestUserAuthoredMessageAt) || stamp(t.createdAt);
	const parent =
		t.lineage?.relationshipToParent === "subagent"
			? ref(m.id, t.lineage.parentThreadId)
			: t.delegatedFrom
				? ref(t.delegatedFrom.environmentId, t.delegatedFrom.threadId)
				: null;
	return {
		key: ref(m.id, t.id),
		id: t.id,
		env: m.id,
		machine: m.label,
		badge: m.badge,
		project: p.key,
		projectName: p.name,
		projectAlias: p.alias,
		name: sanitize(t.title) || msg("untitled"),
		state: m.state === "ready" ? state : "OFFLINE",
		time,
		sent,
		settled,
		sleeping,
		parent,
		pin: t.pinOrderKey,
		pinned: stamp(t.pinnedAt),
		unseen: !t.latestRunQuiet && !t.latestRunBackgroundWake && (!visited || time > visited),
		provider: /claude/i.test(t.providerInstanceId)
			? "Claude"
			: /codex/i.test(t.providerInstanceId)
				? "Codex"
				: sanitize(t.providerInstanceId),
		children: [],
		running: t.runningSubagentCount || 0,
		online: m.state === "ready",
	};
}
export function collect(machines, now = Date.now(), projectAliases = {}) {
	const all = new Map(),
		projects = [],
		lookup = new Map();
	for (const m of machines) {
		if (!m.shell) continue;
		for (const p of m.shell.projects.values()) {
			if (p.deletedAt || p.archivedAt) continue;
			const repo = p.repositoryIdentity;
			const project = {
				key: repo ? "repo/" + (repo.origin?.canonicalKey || repo.canonicalKey || ref(m.id, p.id)) : ref(m.id, p.id),
				alias: Object.hasOwn(projectAliases, p.title) ? projectAliases[p.title] : undefined,
				name: sanitize(p.title) || msg("noProject"),
				env: m.id,
				machine: m.label,
				badge: m.badge,
				online: m.state === "ready",
				pinned: stamp(p.pinnedAt),
				fallback: stamp(p.updatedAt || p.createdAt),
				rows: [],
			};
			projects.push(project);
			lookup.set(ref(m.id, p.id), project);
		}
		for (const raw of m.shell.threads.values()) {
			if (raw.deletedAt || raw.archivedAt) continue;
			const p = lookup.get(ref(m.id, raw.projectId));
			if (!p) continue;
			const t = thread(raw, m, p, now);
			all.set(t.key, t);
			if (!t.parent) p.rows.push(t);
		}
	}
	for (const t of all.values()) {
		const parent = all.get(t.parent);
		if (parent && parent !== t) parent.children.push(t);
	}
	const visited = new Set();
	function roll(t) {
		if (visited.has(t)) return;
		visited.add(t);
		for (const ch of t.children) roll(ch);
		if (!t.online) return;
		const requests = t.children.filter((c) => ["INPUT", "ALLOW"].includes(c.state)).sort(byTime);
		const failed = t.children.filter((c) => c.state === "FAILED" && attentionState(c) && c.time >= t.time);
		const running = t.children.filter((c) => isLive(c) || c.running || ["INPUT", "ALLOW"].includes(c.state));
		t.running = Math.max(t.running, running.length);
		if (!["INPUT", "ALLOW"].includes(t.state) && requests.length) {
			const q = requests[0];
			t.alertTarget = q.alertTarget || q.key;
			t.state = q.state;
			t.time = q.time;
			t.sleeping = false;
		} else if (!urgent(t) && t.running && !isLive(t)) {
			t.state = "WAIT";
			t.time = Math.max(t.time, ...running.map((c) => c.time));
		} else if (!urgent(t) && !isLive(t) && failed.length) {
			const fail = failed.sort(byTime)[0];
			t.alertTarget = fail.alertTarget || fail.key;
			t.state = "FAILED";
			t.time = fail.time;
			t.unseen = true;
		}
		t.failed = failed.length;
		t.children.sort(byState);
	}
	for (const t of all.values()) roll(t);
	return { all, projects, machines, now };
}
export function scope(model, id) {
	const groups = new Map(),
		roots = [];
	for (const p of model.projects) {
		if (id && p.env !== id) continue;
		const group = groups.get(p.key) || { ...p, rows: [], sources: [], time: 0 };
		group.sources.push(p.machine);
		group.pinned = Math.max(group.pinned, p.pinned);
		group.online ||= p.online;
		for (const t of p.rows) {
			roots.push(t);
			group.rows.push(t);
			group.time = Math.max(group.time, t.sent);
		}
		groups.set(p.key, group);
	}
	// A delegated chat stays directly reachable on its own machine even when its parent is elsewhere.
	for (const t of model.all.values()) {
		if (!t.parent || (id && t.env !== id)) continue;
		const parent = model.all.get(t.parent);
		if (parent && (!id || parent.env === id)) continue;
		if (t.settled && !urgent(t)) continue;
		roots.push(t);
		groups.get(t.project)?.rows.push(t);
	}
	const projects = [...groups.values()].sort(
		(a, b) => b.pinned - a.pinned || (b.time || b.fallback) - (a.time || a.fallback) || a.key.localeCompare(b.key),
	);
	const usable = (t) => t.online && !t.sleeping && (!t.settled || ["INPUT", "ALLOW"].includes(t.state));
	const active = roots.filter(usable);
	const pins = roots.filter((t) => t.pinned && !t.settled && !t.sleeping).sort(pinOrder);
	const alerts = active.filter(attentionState).sort(byState);
	const done = active.filter(ready).sort(byTime);
	const history = roots.filter((t) => t.online && !t.sleeping && ["DONE", "FAILED", "STOP"].includes(t.state)).sort(byTime);
	const running = active.filter(isLive).sort(byState);
	const recent = active.slice().sort(bySend);
	for (const p of projects) {
		p.active = p.rows.filter(usable).sort(bySend);
		p.history = p.rows.filter((t) => t.online && !t.sleeping && t.settled).sort(byTime);
		p.attention = alerts.filter((t) => t.project === p.key).length;
		p.working = p.active.filter(isLive).length;
	}
	return { id, projects, active, pins, alerts, done, history, running, recent, now: model.now };
}
export function homeRows(s) {
	const fixed = new Set(s.pins.slice(0, 2).map((t) => t.key));
	// Older unread work uses spare review slots without a bright completion signal.
	const fresh = s.done.filter((t) => !fixed.has(t.key));
	const review = [...s.alerts, ...fresh];
	const work = s.running.filter((t) => !fixed.has(t.key) && !attentionState(t));
	const top = review.slice(0, 9);
	const rest = [...s.alerts.slice(9), ...work, ...fresh.slice(Math.max(0, 9 - s.alerts.length))];
	const used = new Set([...top, ...rest].map((t) => t.key));
	const resume = s.recent.filter((t) => !fixed.has(t.key) && !used.has(t.key));
	const third = [...rest.slice(9), ...resume];
	const second = [...rest.slice(0, 9), ...third.slice(9)];
	const slots = (a) => Array.from({ length: 9 }, (_, i) => a[i] || null);
	return [...slots(top), ...slots(second), ...slots(third), ...third.slice(9 + Math.max(0, 9 - rest.length))];
}
