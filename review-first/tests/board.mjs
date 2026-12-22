import assert from "node:assert/strict";
import test from "node:test";
import { Board } from "../board.mjs";
import { collect, homeRows } from "../model.mjs";
import { keyArt, dialArt } from "../render.mjs";
import { Resvg } from "@resvg/resvg-js";
const now = Date.now(),
	ago = (x) => new Date(now - 60000 * x).toISOString();
function row(id, opts = {}) {
	return {
		id,
		title: "Chat " + id,
		projectId: "p",
		createdAt: ago(600),
		latestUserAuthoredMessageAt: ago(10),
		updatedAt: ago(3),
		status: "completed",
		latestRunCompletedAt: ago(3),
		lastVisitedAt: ago(4),
		...opts,
	};
}
function host(id, threads, state = "ready") {
	return {
		id,
		label: id,
		state,
		shell: {
			threads: new Map(threads.map((t) => [t.id, t])),
			projects: new Map([["p", { id: "p", title: "Project", repositoryIdentity: { canonicalKey: "test" } }]]),
		},
	};
}
const child = (id, parent, opts) => row(id, { lineage: { parentThreadId: parent, relationshipToParent: "subagent" }, ...opts });
const req = { kind: "user_input", createdAt: ago(2) };
function board(...ms) {
	const b = new Board();
	b.refresh(collect(ms, now));
	return b;
}
test("pins are stable. A question temporarily occupies both positions", () => {
	const b = board(
		host("A", [row("pin", { pinnedAt: ago(40), pendingRuntimeRequest: req }), row("done"), row("live", { status: "running" })]),
	);
	const keys = b.view.keys;
	assert.equal(keys[0].key, "A/pin");
	assert.equal(keys[27].key, "A/pin");
	assert.equal(keys[1].key, "A/done");
	assert.equal(keys[9].key, "A/live");
	assert.equal(keys.length, 36);
});
test("child request, nested descent, back, same thread id on different hosts", () => {
	const b = board(host("A", [row("z"), child("x", "z"), child("y", "x", { pendingRuntimeRequest: req })]), host("B", [row("z")]));
	assert.equal(b.key(b.view.keys[0]).open.key, "A/y");
	b.key(b.view.keys[0], true);
	assert.equal(b.view.keys[0].key, "A/x");
	b.key(b.view.keys[0], true);
	assert.equal(b.key(b.view.keys[0]).open.key, "A/y");
	b.key(b.view.keys[32]);
	assert.equal(b.page.id, "A/z");
	b.key(b.view.keys[32]);
	assert.equal(b.page.kind, "home");
	assert.equal(b.every.projects.length, 1);
});
test("machine turn filters the entire board, press restores all, hold inbox escapes filter", () => {
	const b = board(host("A", [row("a")]), host("B", [row("b", { pendingRuntimeRequest: req })]));
	b.rotate(2, 1);
	assert.equal(b.local.active.length, 1);
	assert.equal(b.local.alerts.length, 0);
	assert.match(b.view.keys[31].value, /away/);
	b.key(b.view.keys[31], true);
	assert.equal(b.view.keys[0].key, "B/b");
	b.rotate(2, 2);
	assert.equal(b.host, "B");
	b.press(2);
	assert.equal(b.host, null);
});
test("running child holds parent open. waiting alone never prompts", () => {
	const b = board(host("A", [row("a"), child("a1", "a", { status: "running" }), row("w", { status: "waiting" })]));
	assert.equal(b.every.alerts.length, 0);
	assert.equal(b.every.done.length, 0);
	assert.equal(b.every.running.length, 2);
});
test("offline and stale targets fail closed", () => {
	const b = board(host("A", [row("a", { pinnedAt: ago(1) })]));
	const k = b.view.keys[27];
	b.refresh(collect([host("A", [row("a", { pinnedAt: ago(1) })], "retrying")]));
	assert.equal(b.view.keys[27].t.state, "OFFLINE");
	assert.ok(b.key(k).error);
});
test("no duplicate or lost chats across overflow pages, dial page turn and project home", () => {
	for (const n of [1, 9, 11, 19, 28, 52, 120]) {
		const b = board(
			host(
				"A",
				Array.from({ length: n }, (_, i) =>
					row(String(i), {
						status: i % 5 === 0 ? "running" : "completed",
						pendingRuntimeRequest: i % 3 === 0 ? req : null,
					}),
				),
			),
		);
		const ids = homeRows(b.local)
			.filter(Boolean)
			.map((t) => t.key);
		assert.equal(new Set(ids).size, n);
		assert.equal(ids.length, n);
		if (n > 27) {
			b.touch(1);
			assert.equal(b.page.offset, 27);
		}
		b.rotate(5, 1);
		assert.equal(b.page.kind, "project");
		b.press(5);
		assert.equal(b.page.kind, "home");
	}
});
test("a captured key still opens its original destination after reorder", () => {
	const b = board(host("A", [row("a")]));
	const k = b.view.keys[0];
	b.refresh(collect([host("A", [row("a"), row("b", { pendingRuntimeRequest: req })])]));
	assert.equal(b.key(k).open.id, "a");
	assert.equal(b.key(b.view.keys[0]).open.id, "b");
});
test("all LCDs render well-formed images, including escaped markup", () => {
	const b = board(host("This Mac", [row("a", { title: '<&> 📸 😀 sample "test"' }), row("b")]));
	for (const k of b.view.keys) assert.equal(new Resvg(keyArt(k)).render().width, 144);
	b.view.dials.forEach((d, i) => assert.equal(new Resvg(dialArt(d, i)).render().width, 200));
});
test("touching History keeps project or family scope, and Back restores the choice", () => {
	const m = host("A", [row("a"), child("c", "a"), row("b", { projectId: "q" })]);
	m.shell.projects.set("q", { title: "Other", id: "q" });
	const b = board(m);
	b.navigate("project", "repo/test");
	b.update();
	b.touch(3);
	assert.deepEqual(
		b.view.grid.map((k) => k.key),
		["A/a"],
	);
	b.key(b.view.keys[32]);
	assert.equal(b.page.kind, "project");
	b.key(b.view.keys[0], true);
	b.touch(3);
	assert.deepEqual(
		b.view.grid.map((k) => k.key),
		["A/c"],
	);
	b.touch(3);
	assert.equal(b.page.kind, "family");
});
test("touching the Time LCD pages long lists and updates the counter", () => {
	const b = board(
		host(
			"A",
			Array.from({ length: 70 }, (_, i) => row(String(i))),
		),
	);
	b.touch(1);
	assert.equal(b.page.offset, 27);
	assert.equal(b.view.dials[1].left, "2 / 3");
	assert.equal(b.view.keys[0].key, b.view.grid[27].key);
});
test("quiet machine still exposes historical results and the correct project", () => {
	const b = board(host("A", [row("x", { settledOverride: "settled" })]), host("B", [row("y")]));
	b.rotate(2, 1);
	assert.equal(b.view.keys[0].value, "History");
	b.key(b.view.keys[0]);
	assert.deepEqual(
		b.view.grid.map((k) => k.key),
		["A/x"],
	);
	b.press(5);
	assert.equal(b.host, "A");
	assert.equal(b.page.kind, "home");
});
test("a delegated agent on another host surfaces in All and respects the filter", () => {
	const b = board(
		host("A", [row("a")]),
		host("B", [row("b", { delegatedFrom: { environmentId: "A", threadId: "a" }, pendingRuntimeRequest: req })]),
	);
	assert.equal(b.every.active.length, 1);
	assert.equal(b.key(b.view.keys[0]).open.key, "B/b");
	b.rotate(2, 1);
	assert.equal(b.key(b.view.keys[0]).open.key, "A/a");
	b.rotate(2, 1);
	assert.equal(b.key(b.view.keys[0]).open.key, "B/b");
});
function checkArrows(b, prev, next) {
	for (const [index, target] of [
		[34, prev],
		[35, next],
	]) {
		const key = b.view.keys[index];
		assert.equal(key.disabled, target === null);
		assert.equal(key.value, target === null ? "" : "Page " + target);
		const art = keyArt(key, now);
		assert.match(art, index === 34 ? />PREV</ : />NEXT</);
		if (target === null) {
			assert.doesNotMatch(art, />Page |>[0-9]/);
			const view = b.view;
			b.key(key);
			assert.equal(b.view, view);
		} else assert.ok(art.includes(">Page " + target + "<"));
	}
}
test("57 projects stop at both ends, with correct destinations and exact page on Back", () => {
	const m = host("A", []);
	m.shell.projects = new Map(Array.from({ length: 57 }, (_, n) => [String(n), { id: String(n), title: "Project " + n }]));
	const b = board(m);
	const tap = (i) => b.key(b.view.keys[i]);
	assert.equal(b.view.keys[33].type, "projects");
	tap(33);
	const visited = new Set();
	for (const [idx, n] of [27, 27, 3].entries()) {
		assert.equal(b.view.keys.length, 36);
		assert.equal(b.view.keys[32].value, idx + 1 + " / 3");
		checkArrows(b, idx === 0 ? null : idx, idx === 2 ? null : idx + 2);
		const items = b.view.keys.slice(0, 27).filter(Boolean);
		assert.equal(items.length, n);
		for (const k of items) visited.add(k.key);
		tap(35);
	}
	assert.equal(visited.size, 57);
	assert.equal(b.page.offset, 54);
	b.touch(1);
	assert.equal(b.page.offset, 54);
	tap(0);
	assert.equal(b.page.kind, "project");
	checkArrows(b, null, null);
	tap(35);
	assert.equal(b.page.offset, 0);
	tap(32);
	assert.equal(b.page.kind, "projects");
	assert.equal(b.page.offset, 54);
	checkArrows(b, 2, null);
	tap(34);
	assert.equal(b.page.offset, 27);
});
test("two-page Home has exactly one usable arrow, even after a stale key release", () => {
	const b = board(
		host(
			"A",
			Array.from({ length: 48 }, (_, i) => row(String(i))),
		),
	);
	checkArrows(b, null, 2);
	const next = b.view.keys[35];
	b.key(next);
	checkArrows(b, 1, null);
	b.key(next);
	assert.equal(b.page.offset, 27);
	b.key(b.view.keys[34]);
	checkArrows(b, null, 2);
	b.refresh(collect([host("A", [row("one")])], now));
	checkArrows(b, null, null);
});
test("arrows page Home, history and agent lists, clamp on refresh, preserve filter", () => {
	const m = host("A", [
		...Array.from({ length: 43 }, (_, i) => row("p" + i)),
		...Array.from({ length: 58 }, (_, i) => child("c" + i, "p0")),
	]);
	const b = board(m, host("B", [row("y")]));
	b.rotate(2, 1);
	const next = () => b.key(b.view.keys[35]);
	next();
	assert.equal(b.page.offset, 27);
	assert.equal(b.host, "A");
	b.touch(3);
	next();
	assert.equal(b.page.offset, 27);
	b.key(b.view.keys[32]);
	assert.equal(b.page.offset, 27);
	b.key(b.view.keys[34]);
	b.key(
		b.view.keys.find((k) => k?.key === "A/p0"),
		true,
	);
	next();
	next();
	assert.equal(b.page.kind, "family");
	assert.equal(b.page.offset, 54);
	b.refresh(collect([host("A", [row("p0"), child("c1", "p0")])], now));
	assert.equal(b.page.offset, 0);
	assert.equal(b.view.keys[0].key, "A/c1");
	assert.equal(b.view.keys[34].disabled, true);
});
test("filters intersect, clear individually, and leave the other machines’ alerts reachable", () => {
	const b = board(
		host("A", [
			row("older", {
				providerInstanceId: "codex",
				latestRunCompletedAt: ago(90),
				latestUserAuthoredMessageAt: ago(100),
			}),
			row("current", { providerInstanceId: "codex-work" }),
			row("other", { providerInstanceId: "claude-work" }),
			row("live", { providerInstanceId: "claude-work", status: "running" }),
		]),
		host("B", [row("request", { pendingRuntimeRequest: req })]),
	);
	b.rotate(2, 1);
	b.rotate(0, -1);
	assert.equal(b.view.dials[0].title, "Done");
	b.rotate(1, 1);
	b.rotate(4, -1);
	assert.equal(b.view.dials[4].title, "Codex");
	assert.deepEqual(
		b.view.grid.map((k) => k.key),
		["A/current"],
	);
	assert.match(b.view.keys[31].value, /away/);
	b.press(1);
	assert.equal(b.view.grid.length, 2);
	b.press(4);
	assert.equal(b.view.grid.length, 3);
	b.press(0);
	assert.equal(b.view.grid.filter(Boolean).length, 4);
	assert.equal(b.host, "A");
	b.rotate(0, 1);
	assert.equal(b.view.keys[0].type, "clear");
	b.key(b.view.keys[31], true);
	assert.equal(b.view.keys[0].key, "B/request");
	assert.equal(b.host, null);
	assert.equal(b.view.dials[0].title, "All states");
});
test("rolling window advances with refresh but never hides running work", () => {
	const m = host("A", [row("one"), row("older", { status: "running", latestRunStartedAt: ago(120) })]);
	const b = board(m);
	b.rotate(1, 1);
	assert.equal(b.view.grid.length, 2);
	b.refresh(collect([m], now + 3600000));
	assert.deepEqual(
		b.view.grid.map((k) => k.key),
		["A/older"],
	);
	b.key(b.view.keys[32], true);
	assert.equal(b.view.dials[1].title, "Any time");
});
test("filtered searches include matching pins, keep project context and expose all pins via the LCD", () => {
	const b = board(host("A", [row("only", { pinnedAt: ago(15), providerInstanceId: "codex" })]));
	b.rotate(4, 1);
	assert.equal(b.view.keys[0].key, "A/only");
	assert.equal(b.view.keys[27].key, "A/only");
	b.key(b.view.keys[29]);
	assert.equal(b.view.keys[0].key, "A/only");
	b.rotate(0, 1);
	assert.equal(b.view.dials[5].title, "Project");
	assert.equal(b.view.keys[0].type, "clear");
	b.touch(4);
	assert.equal(b.view.keys[0].key, "A/only");
	b.key(b.view.keys[32]);
	b.key(b.view.keys[0]);
	assert.equal(b.view.dials[0].title, "All states");
	assert.equal(b.view.dials[5].title, "Project");
});
test("only outstanding requests and fresh failures flash, with titles visible in both frames", () => {
	const m = host("A", [
		row("ask", { pendingRuntimeRequest: req, pinnedAt: ago(12), lastVisitedAt: ago(1) }),
		row("approve", { pendingRuntimeRequest: { ...req, kind: "approval" } }),
		row("new", { status: "failed" }),
		row("old", { status: "failed", lastVisitedAt: ago(1) }),
		row("closed", { status: "failed", settledOverride: "settled" }),
		row("parked", { status: "waiting" }),
		row("reading", { status: "running" }),
		row("done"),
	]);
	const b = board(m);
	assert.equal(b.view.keys[27].flash, "INPUT");
	assert.equal(b.view.keys[31].flash, undefined);
	for (const k of b.view.keys.filter(Boolean)) {
		const plain = keyArt(k, now),
			bright = keyArt(k, now, true);
		const expected = { ask: "INPUT", approve: "ALLOW", new: "FAILED" }[k.t?.id];
		assert.equal(k.flash, expected);
		if (!expected) assert.equal(plain, bright);
		else {
			assert.ok(bright.includes(expected === "FAILED" ? "#ff6066" : "#ffda39"));
			assert.notEqual(plain, bright);
			assert.deepEqual(plain.match(/>[^<>]+<\/text>/g), bright.match(/>[^<>]+<\/text>/g));
			assert.equal(new Resvg(bright).render().width, 144);
		}
	}
	b.touch(3);
	assert.equal(b.view.keys.find((k) => k?.t?.id === "closed").flash, undefined);
	assert.equal(b.view.keys.find((k) => k?.t?.id === "old").flash, undefined);
	const resolved = host("A", [row("ask"), row("approve"), row("new", { status: "failed", lastVisitedAt: ago(1) })]);
	b.refresh(collect([resolved], now));
	assert.equal(b.view.keys.filter((k) => k?.flash).length, 0);
});
test("alert on an agent flashes its parent and follows it into the agent list", () => {
	const b = board(host("A", [row("parent"), child("c", "parent", { pendingRuntimeRequest: req })]));
	assert.equal(b.view.keys[0].flash, "INPUT");
	b.key(b.view.keys[0], true);
	assert.equal(b.view.keys[0].flash, "INPUT");
	assert.equal(b.view.keys[31].flash, undefined);
	b.key(b.view.keys[32]);
	b.refresh(
		collect(
			[host("A", [row("parent", { status: "running", latestRunStartedAt: ago(20) }), child("c", "parent", { status: "failed" })])],
			now,
		),
	);
	assert.deepEqual(
		b.view.grid.filter(Boolean).map((k) => k.key),
		["A/parent"],
	);
	assert.equal(b.view.keys[0].flash, "FAILED");
	b.key(b.view.keys[0], true);
	assert.equal(b.view.keys[0].flash, "FAILED");
});
test("Inbox signals hidden alerts across pages, filters and machines, and stops when seen", () => {
	const b = board(
		host("A", [row("ask", { pendingRuntimeRequest: req }), ...Array.from({ length: 35 }, (_, i) => row(String(i)))]),
		host("B", [row("b")]),
	);
	assert.equal(b.view.keys[31].flash, undefined);
	b.key(b.view.keys[35]);
	assert.equal(b.view.keys[31].flash, "INPUT");
	b.key(b.view.keys[34]);
	assert.equal(b.view.keys[31].flash, undefined);
	b.rotate(0, 2);
	assert.equal(b.view.keys[31].flash, "INPUT");
	b.key(b.view.keys[31]);
	assert.equal(b.view.keys[0].flash, "INPUT");
	assert.equal(b.view.keys[31].flash, undefined);
	b.rotate(2, 2);
	assert.equal(b.view.keys[31].flash, "INPUT");
	b.refresh(collect([host("A", [row("fail", { status: "failed" })]), host("B", [row("b")])], now));
	assert.equal(b.view.keys[31].flash, "FAILED");
	b.key(b.view.keys[31], true);
	assert.equal(b.view.keys[0].flash, "FAILED");
	assert.equal(b.view.keys[31].flash, undefined);
});
