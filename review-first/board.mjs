import { msg, count } from "./i18n.mjs";
import { scope, homeRows, isLive, urgent, ready, byTime, attentionState } from "./model.mjs";
import { filterDials, filterOptions, applyFilters } from "./filters.mjs";
export const labels = ["status", "time", "machines", "history", "provider", "projects"];
const pages = ["inbox", "chats", "machines", "history", "pins", "projects"];
const pageSize = 27;
const wrap = (n, len) => ((n % len) + len) % len;
const clip = (n, len) => Math.min(Math.max(0, n), Math.max(0, len - 1));
const tile = (t, extra = {}) => t && { type: "chat", key: t.key, t, flash: attentionState(t), ...extra };
const shortcut = (p) => ({ type: "project", key: p.key, p });
const control = (name, note, value, style) => ({ type: name, name, note, value, style });
const range = (a, n) => (a.length ? n + 1 + "/" + a.length : "0");
export class Board {
	constructor() {
		this.host = null;
		this.filters = {};
		this.reset();
	}
	reset() {
		this.page = { kind: "home", offset: 0 };
		this.stack = [];
		this.cursor = [];
		this.focus = -1;
		this.projectCycle = null;
	}
	navigate(kind, id) {
		if (kind === "home") {
			this.reset();
			return;
		}
		if (this.page.kind !== kind || (kind === "family" && id !== this.page.id)) {
			this.stack.push({ ...this.page });
			if (this.stack.length > 20) this.stack.shift();
		}
		this.page = { kind, id, offset: 0 };
		this.focus = -1;
	}
	back() {
		this.page = this.stack.pop() || { kind: "home", offset: 0 };
		this.focus = -1;
	}
	changePage(delta) {
		const offset = pageSize * clip(this.page.offset / pageSize + delta, this.view.pageCount);
		if (offset === this.page.offset) return;
		this.page.offset = offset;
		this.focus = -1;
		this.update();
	}
	chooseHost(host) {
		this.host = host;
		this.reset();
	}
	refresh(model) {
		this.model = model;
		this.every = scope(model, null);
		this.local = this.host ? scope(model, this.host) : this.every;
		this.options = filterOptions(model);
		for (const i of filterDials) {
			if (!this.filters[i]) continue;
			const current = this.options[i].find((o) => o.name === this.filters[i].name);
			if (current) this.filters[i] = current;
			else this.options[i].push(this.filters[i]);
		}
		this.update();
	}
	setFilter(i, option) {
		if (!option && !this.filters[i]) return;
		this.projectCycle = null;
		if (option && option !== this.options[i][0]) this.filters[i] = option;
		else delete this.filters[i];
		this.page.offset = 0;
		this.focus = -1;
		this.update();
	}
	clearFilters() {
		this.filters = {};
		this.projectCycle = null;
		this.page.offset = 0;
		this.focus = -1;
	}
	update() {
		const { page, model, local, every } = this;
		const filters = Object.values(this.filters);
		const filtered = filters.length > 0;
		const matches = (t) => filters.every((f) => f.test(t));
		const s = filtered ? applyFilters(local, matches) : local;
		const { kind, id } = page;
		const isProject = kind === "project" || (kind === "history" && page.context === "project");
		const project = isProject ? s.projects.find((p) => p.key === id) : null;
		const projectName = project?.name ?? (isProject ? local.projects.find((p) => p.key === id)?.name : null);
		const family = kind === "family" || (kind === "history" && page.context === "family") ? model.all.get(id) : null;
		const kids = (family?.children || []).filter((t) => (!this.host || t.env === this.host) && matches(t));
		const history = family
			? kids.filter((t) => t.online && ["DONE", "FAILED", "STOP"].includes(t.state)).sort(byTime)
			: isProject
				? s.history.filter((t) => t.project === id)
				: s.history;
		const pins = s.pins.slice(0, 2);
		const fixed = new Set(pins.map((t) => t.key));
		const stripPins = (t) => filtered || !fixed.has(t.key) || urgent(t);
		const hosts = [{ id: null, label: msg("allMachines"), state: "ready" }, ...model.machines];
		const inbox = [...local.alerts, ...local.done];
		const quick = s.projects.filter((p) => p.active.length).slice(0, 2);
		for (const p of s.projects) if (quick.length < 2 && !quick.includes(p)) quick.push(p);
		let grid;
		switch (kind) {
			case "home":
				// A matching pinned chat can be the only result of a search.
				grid = homeRows(filtered ? { ...s, pins: [] } : s)
					.filter((t) => !filtered || t)
					.map((t, i) => tile(t, { recent: t && i >= 18 && !isLive(t) && !urgent(t) && !ready(t), alert: urgent(t || {}) }));
				break;
			case "inbox":
				grid = inbox.map((t) => tile(t, { alert: true }));
				break;
			case "family":
				grid = kids.map((t) => tile(t, { child: true }));
				break;
			case "project":
				grid = [...(project?.active || []).filter(stripPins), ...(project?.history || [])].map((t) => tile(t, { recent: t.settled }));
				break;
			case "projects":
				grid = s.projects.map(shortcut);
				break;
			case "pins":
				grid = s.pins.map((t) => tile(t, { pin: true }));
				break;
			case "machines":
				grid = hosts.map((m) => ({
					type: "machine",
					key: m.id || "*",
					m,
					total: (m.id ? scope(model, m.id) : every).active.length,
				}));
				break;
			case "history":
				grid = history.map((t) => tile(t, { recent: true, child: !!family }));
				break;
			default:
				grid = s.recent.filter(stripPins).map((t) => tile(t));
		}
		const choices = grid.filter(Boolean);
		const lists = [this.options[0], this.options[1], hosts, history, this.options[4], s.projects];
		const pos = lists.map((a, i) => {
			if (i === 2) return hosts.findIndex((m) => m.id === this.host);
			if (filterDials.includes(i))
				return Math.max(
					0,
					a.findIndex((f) => f.name === this.filters[i]?.name),
				);
			const key = i === 5 && project ? project.key : this.cursor[i];
			return Math.max(
				0,
				a.findIndex((t) => t.key === key),
			);
		});
		const pageCount = Math.max(1, Math.ceil(grid.length / pageSize));
		const pageIndex = clip(Math.floor(page.offset / pageSize), pageCount);
		page.offset = pageIndex * pageSize;
		const keys = Array.from({ length: pageSize }, (_, i) => grid[page.offset + i] || null);
		if (!choices.length) {
			const unavailable = this.host && model.machines.find((m) => m.id === this.host)?.state !== "ready";
			const clear = filtered && !unavailable && !["inbox", "pins", "machines"].includes(kind);
			keys[0] = clear
				? control("clear", msg("noMatch"), msg("clear"), "WAIT")
				: control(
						"empty",
						unavailable
							? msg("offline")
							: kind === "inbox"
								? msg("emptyInbox")
								: kind === "family"
									? msg("noAgents")
									: kind === "home"
										? msg("noChats")
										: msg("empty"),
						unavailable ? msg("retry") : s.history.length ? msg("history") : msg("home"),
						"dim",
					);
		}
		for (let i = 0; i < 2; i++) keys.push(kind === "pins" ? null : tile(pins[i], { pin: true }));
		for (let i = 0; i < 2; i++) keys.push(quick[i] ? shortcut(quick[i]) : null);
		const elsewhere = every.alerts.filter((t) => t.env !== this.host).length;
		const off = this.host && elsewhere ? msg("away", elsewhere) : msg("ready", local.done.length);
		// Use the fixed Inbox key for alerts hidden by paging, drill-down or filters.
		const visible = new Set(keys.filter((k) => k?.flash).map((k) => k.t.alertTarget || k.key));
		const hidden = (t) => !visible.has(t.alertTarget || t.key);
		const unseen = local.alerts.find(hidden) || every.alerts.find(hidden);
		const inboxKey = control(
			"inbox",
			local.alerts.length ? count(local.alerts.length, "alert") : msg("inbox"),
			off,
			local.alerts.length ? "INPUT" : this.host && elsewhere ? "WAIT" : "nav",
		);
		if (unseen) inboxKey.flash = attentionState(unseen);
		keys.push(
			inboxKey,
			control("back", kind === "home" ? msg("home") : msg("back"), pageIndex + 1 + " / " + pageCount, "nav"),
			control("projects", msg("projects"), s.projects.length + " " + msg("total"), "nav"),
			...[-1, 1].map((delta) => {
				const target = pageIndex + delta;
				const disabled = target < 0 || target >= pageCount;
				return { type: "page", delta, disabled, value: disabled ? "" : msg("page", target + 1) };
			}),
		);
		if (this.focus >= 0) {
			const choice = lists[this.focus][pos[this.focus]];
			for (const k of keys)
				if (k && choice && k.key && (k.key === choice.key || (k.type === "machine" && k.m.id === choice.id))) k.selected = true;
		}
		const current = hosts[pos[2]];
		const online = model.machines.filter((m) => m.state === "ready").length;
		const asDial = (t, left, empty, detail) =>
			t
				? { left, title: t.name, detail: t.machine + " · " + msg(t.state), color: t.state }
				: { left, title: empty, detail, color: "dim" };
		const p = s.projects[pos[5]];
		const pageLabel = pageIndex + 1 + " / " + pageCount;
		const source =
			kind === "history"
				? history
				: kind === "inbox"
					? inbox
					: kind === "pins"
						? s.pins
						: family
							? kids
							: isProject
								? project?.active || []
								: s.active;
		const codex = source.filter((t) => t.provider === "Codex").length;
		const claude = source.filter((t) => t.provider === "Claude").length;
		const dials = [
			{
				left: count(local.alerts.length, "alert"),
				title: this.filters[0]?.name || msg("allStates"),
				detail: msg("live", source.filter(isLive).length) + " · " + msg("unread", source.filter(ready).length),
				color: local.alerts.length ? "INPUT" : this.filters[0] ? "WAIT" : "LIVE",
			},
			{
				left: pageLabel,
				title: this.filters[1]?.name || msg("anyTime"),
				detail:
					count(
						choices.length,
						kind === "projects" ? "project" : kind === "family" ? "agent" : kind === "machines" ? "machine" : "chat",
					) +
					" · " +
					(filtered && !["inbox", "pins", "machines"].includes(kind) ? msg("filtered") : msg("total")),
				color: this.filters[1] ? "WAIT" : "nav",
			},
			{
				left: online + "/" + model.machines.length + " " + msg("online"),
				title: current?.label || msg("offline"),
				detail:
					current?.state === "ready"
						? count(local.active.length, "chat") + " · " + msg("live", local.running.length)
						: msg("retrying"),
				color: current?.state !== "ready" ? "FAILED" : this.host ? "WAIT" : "LIVE",
			},
			asDial(
				history[pos[3]],
				range(history, pos[3]),
				msg("noResults"),
				family ? msg("family") : isProject ? msg("thisProject") : msg("allProjects"),
			),
			{
				left: count(source.length, "chat"),
				title: this.filters[4]?.name || msg("providers"),
				detail: this.filters[4] ? msg("pressClear") : "Codex " + codex + " · Claude " + claude,
				color: this.filters[4] ? "WAIT" : "proj",
			},
			{
				left: project ? range(s.projects, pos[5]) : s.projects.length + " " + msg("total"),
				title:
					projectName ||
					family?.name ||
					{
						home: msg("home"),
						inbox: msg("inbox"),
						history: msg("history"),
						pins: msg("pins"),
						machines: msg("machines"),
						projects: msg("projects"),
						chats: msg("allChats"),
					}[kind] ||
					msg("home"),
				detail: project
					? count(project.active.length, "chat") + " · " + msg("live", project.working)
					: isProject
						? msg("noMatch")
						: family
							? count(kids.length, "agent")
							: p
								? msg("upNext") + " · " + p.name
								: msg("noProjects"),
				color: "proj",
			},
		];
		if (this.host && elsewhere) dials[0].left = local.alerts.length + " / " + msg("out", elsewhere);
		this.view = { lists, pos, keys, dials, grid, project, family, pageCount };
		return this.view;
	}
	rotate(i, ticks, now = Date.now()) {
		const { lists, pos, project } = this.view;
		const a = lists[i];
		if (!a?.length || !ticks) return;
		if (filterDials.includes(i)) {
			this.setFilter(i, a[wrap(pos[i] + ticks, a.length)]);
			return;
		}
		if (i === 2) {
			this.chooseHost(a[wrap(pos[i] + ticks, a.length)].id);
			this.refresh(this.model);
			return;
		}
		if (i === 5) {
			const cycle = this.projectCycle;
			const order = cycle && now - cycle.time < 2500 ? cycle.order.filter((k) => a.some((p) => p.key === k)) : a.map((p) => p.key);
			if (!order.length) return;
			this.projectCycle = { order, time: now };
			const at = project ? order.indexOf(project.key) + 1 : 0;
			const k = wrap(at + ticks, order.length + 1);
			if (!k) this.reset();
			else this.navigate("project", order[k - 1]);
			this.update();
			return;
		}
		this.focus = i;
		this.cursor[i] = a[wrap(pos[i] + ticks, a.length)].key;
		this.update();
	}
	press(i) {
		const { lists, pos } = this.view;
		if (filterDials.includes(i)) {
			this.setFilter(i, null);
			return;
		}
		if (i === 2) {
			this.chooseHost(null);
			this.refresh(this.model);
			return;
		}
		if (i === 5) {
			this.reset();
			this.update();
			return;
		}
		const t = lists[i][pos[i]];
		if (!t) return;
		return this.key(tile(t));
	}
	touch(i) {
		// An extra tap can page long lists without turning through every key.
		if (i === 1 && this.view.pageCount > 1) {
			this.changePage(1);
			return;
		}
		if (i === 3 && this.page.kind === "history") {
			this.back();
			this.update();
			return;
		}
		const { kind, id } = this.page;
		this.navigate(pages[i]);
		if (i === 3 && ["family", "project"].includes(kind)) Object.assign(this.page, { context: kind, id });
		this.update();
	}
	key(k, hold = false) {
		if (!k) return;
		switch (k.type) {
			case "chat": {
				const t = this.model.all.get(k.key);
				if (!t?.online) return { error: true };
				if (hold) {
					if (t.children.some((c) => !this.host || c.env === this.host)) this.navigate("family", t.key);
					else return { error: true };
					break;
				}
				const dest = k.alert && k.t.alertTarget && !this.host ? this.model.all.get(k.t.alertTarget) : t;
				if (!dest?.online) return { error: true };
				return { open: dest };
			}
			case "page":
				if (!k.disabled) this.changePage(k.delta);
				return;
			case "project":
				this.navigate("project", k.key);
				break;
			case "machine":
				this.chooseHost(k.m.id);
				this.refresh(this.model);
				return;
			case "projects":
				this.navigate("projects");
				break;
			case "inbox":
				if (hold) {
					this.clearFilters();
					this.chooseHost(null);
					this.refresh(this.model);
				}
				this.navigate("inbox");
				break;
			case "clear":
				this.clearFilters();
				break;
			case "back":
				if (hold) this.clearFilters();
				if (hold || this.page.kind === "home") this.reset();
				else this.back();
				break;
			case "empty":
				if (k.value === msg("retry")) return { retry: true };
				this.navigate(k.value === msg("history") ? "history" : "home");
				break;
		}
		this.update();
	}
}
