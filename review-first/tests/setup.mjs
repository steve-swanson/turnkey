import { test } from "node:test";
import assert from "node:assert/strict";
import { displayMachines, validateDisplay } from "../display.mjs";
import { options, selectPeers } from "../discovery.mjs";
import { locales, setLanguage, msg } from "../i18n.mjs";
import { Board } from "../board.mjs";
import { collect } from "../model.mjs";
import { keyArt, dialArt } from "../render.mjs";
import { examples, previewAllowed } from "../samples.mjs";

const links = [
	{ environmentId: "a", label: "Builder", status: "reachable" },
	{ environmentId: "b", label: "Backup", status: "reachable" },
	{ environmentId: "c", label: "Old", status: "expired" },
];
test("local-only is default, all excludes expired peers and ambiguous names require a stable ID", () => {
	assert.deepEqual(selectPeers(links, options([])), []);
	assert.deepEqual(selectPeers(links, options(["--all"])), links.slice(0, 2));
	assert.deepEqual(selectPeers(links, options(["--peer", "Backup", "--peer", "b"])), [links[1]]);
	const duplicate = [...links, { environmentId: "d", label: "Builder", status: "reachable" }];
	assert.throws(() => selectPeers(duplicate, options(["--peer", "Builder"])));
	assert.throws(() => selectPeers(links, options(["--peer", "c"])));
	assert.throws(() => options(["--list", "--all"]));
	assert.deepEqual(selectPeers(duplicate, options(["--peer", "a"])), [links[0]]);
});
test("T3 names and distinct badges work with no file. Optional overrides never alter identities", () => {
	const machines = [
		{ id: "a", label: "Builder" },
		{ id: "b", label: "Backup" },
		{ id: "c", local: true, label: "Laptop" },
	];
	const auto = displayMachines(machines);
	assert.deepEqual(
		auto.map((m) => m.label),
		["Laptop", "Builder", "Backup"],
	);
	assert.equal(new Set(auto.map((m) => m.badge)).size, 3);
	const custom = displayMachines(
		machines,
		validateDisplay({ machineOrder: ["b", "c"], badges: { b: "Q" }, machineAliases: { b: "Queue" } }),
	);
	assert.equal(custom[0].id, "b");
	assert.equal(custom[0].label, "Queue");
	assert.equal(custom[0].badge, "Q");
	assert.equal(machines[1].label, "Backup");
	assert.throws(() => validateDisplay({ motion: "no" }));
	assert.throws(() => validateDisplay({ machineOrder: "a" }));
});
test("translated messages keep the same substitutions and empty boards remain navigable", () => {
	const vars = (words) =>
		Object.entries(words)
			.map(([key, value]) => [key, value.match(/\{\w+\}/g) || []])
			.sort();
	try {
		for (const [lang, words] of Object.entries(locales)) {
			assert.deepEqual(vars(words), vars(locales.en));
			setLanguage(lang);
			const b = new Board();
			b.refresh(collect([]));
			assert.equal(b.view.keys[32].note, words.home);
			assert.equal(b.view.dials[0].title, words.allStates);
			assert.ok(keyArt(b.view.keys[35]).includes(msg("next")));
			for (const [i, d] of b.view.dials.entries()) assert.doesNotMatch(dialArt(d, i), /undefined|\{n\}/);
			b.key(b.view.keys[33]);
			b.key(b.view.keys[32]);
			assert.equal(b.page.kind, "home");
		}
	} finally {
		setLanguage("en");
	}
});
test("sample keys never have chat IDs, expire, and yield to real alerts", () => {
	const b = new Board();
	b.refresh(collect([]));
	assert.equal(previewAllowed(b, 110, 100), true);
	for (const k of examples(100)) {
		assert.equal(k.t.id, undefined);
		assert.equal(b.key(k), undefined);
	}
	assert.equal(previewAllowed(b, 110, 110), false);
	b.view.keys[31].flash = "FAILED";
	assert.equal(previewAllowed(b, 110, 100), false);
});
