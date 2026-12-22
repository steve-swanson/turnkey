import { examples, previewAllowed } from "./samples.mjs";
import { setLanguage } from "./i18n.mjs";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { connect } from "./feed.mjs";
import { collect } from "./model.mjs";
import { displayMachines, validateDisplay } from "./display.mjs";
import { Board } from "./board.mjs";
import { keyArt, dialArt, imageUri } from "./render.mjs";

const arg = (k) => process.argv[process.argv.indexOf("-" + k) + 1];
if (process.argv.includes("-info")) {
	try {
		setLanguage(JSON.parse(arg("info")).application.language);
	} catch {
		setLanguage("en");
	}
}
const dir = join(homedir(), "Library/Application Support/Review First");
mkdirSync(dir, { recursive: true, mode: 0o700 });
const setup = join(dir, "setup.json");
const preview = join(dir, "preview-until");
let samples = [],
	demoUntil = 0,
	demoTimer;
const displayKey = (i) => samples[i] || board.view.keys[i];
function stopPreview() {
	clearTimeout(demoTimer);
	samples = [];
	demoUntil = 0;
}
function checkPreview() {
	if (!existsSync(preview)) return;
	try {
		const until = Number(readFileSync(preview, "utf8"));
		unlinkSync(preview);
		const now = Date.now();
		if (!Number.isFinite(until) || !previewAllowed(board, until, now)) return;
		stopPreview();
		demoUntil = Math.min(until, now + 120000);
		samples = examples(now);
		demoTimer = setTimeout(() => {
			stopPreview();
			draw();
		}, demoUntil - now);
	} catch {
		health.errors++;
	}
}
const plugin = arg("pluginUUID");
const sd = new WebSocket("ws://127.0.0.1:" + Number(arg("port")));
const post = (event, context, payload) => {
	if (sd.readyState === 1) sd.send(JSON.stringify({ event, context, payload }));
};
const visible = new Map(),
	held = new Map(),
	cache = new Map(),
	flashes = new Map();
const halfCycleMs = 600;
let flashTimer,
	bright = true;
const board = new Board();
let config,
	client,
	pending,
	timer,
	diagnostics,
	mode = "starting",
	lastHealth = "",
	stopDelay;
const health = { started: new Date().toISOString(), images: 0, feedback: 0, errors: 0 };
const displayFile = join(dir, "display.json");
let display = {};
try {
	if (existsSync(displayFile)) display = validateDisplay(JSON.parse(readFileSync(displayFile, "utf8")));
} catch {
	health.displayError = true;
}
function writeHealth() {
	if (diagnostics) return;
	diagnostics = setTimeout(() => {
		diagnostics = null;
		const status = {
			...health,
			mode,
			keys: [...visible.values()].filter((v) => !v.dial).length,
			dials: [...visible.values()].filter((v) => v.dial).length,
			hosts: client?.machines.map((m) => ({
				machine: m.label,
				status: m.state,
				rows: m.shell?.threads.size || 0,
			})),
			chats: board.every?.active.length,
			projects: board.every?.projects.length,
			pins: board.every?.pins.length,
			filter: board.local?.id ? board.model?.machines.find((m) => m.id === board.local.id)?.label : "All",
			view: board.page.kind,
			page: board.page.offset / 27 + 1,
			pages: board.view?.pageCount,
			flashingKeys: flashes.size,
			sampleAlerts: samples.filter(Boolean).length,
		};
		const serialized = JSON.stringify(status);
		if (serialized !== lastHealth) {
			try {
				writeFileSync(join(dir, "health.json"), serialized, { mode: 0o600 });
				lastHealth = serialized;
			} catch {}
		}
	}, 500);
}
function sendKey(ctx, art) {
	if (cache.get(ctx) === art) return;
	post("setImage", ctx, { image: imageUri(art), target: 0 });
	health.images++;
	cache.set(ctx, art);
}
function syncFlashes() {
	if (!flashes.size) {
		clearInterval(flashTimer);
		flashTimer = undefined;
		bright = true;
	} else if (!flashTimer) {
		// Only resend the two pre-rendered frames for visible, actionable alerts.
		flashTimer = setInterval(() => {
			bright = !bright;
			for (const [ctx, frames] of flashes) sendKey(ctx, bright ? frames.bright : frames.normal);
		}, halfCycleMs);
	}
}
function draw() {
	if (!board.view || !visible.size) return;
	const now = Date.now();
	if (samples.length && !previewAllowed(board, demoUntil, now)) stopPreview();
	flashes.clear();
	for (const [ctx, { dial, index }] of visible) {
		if (dial) {
			const art = dialArt(board.view.dials[index], index);
			if (cache.get(ctx) === art) continue;
			post("setFeedback", ctx, { canvas: imageUri(art) });
			health.feedback++;
			cache.set(ctx, art);
		} else {
			const key = displayKey(index);
			const normal = keyArt(key, now);
			if (key?.flash && display.motion !== false) {
				const frames = { normal, bright: keyArt(key, now, true) };
				flashes.set(ctx, frames);
				sendKey(ctx, bright ? frames.bright : normal);
			} else sendKey(ctx, normal);
		}
	}
	syncFlashes();
	writeHealth();
}
function refresh() {
	pending = null;
	if (!client || !visible.size) return;
	board.refresh(collect(displayMachines(client.machines, display), Date.now(), display.projectAliases));
	checkPreview();
	draw();
}
function start() {
	clearTimeout(stopDelay);
	if (!config || client || !visible.size) return;
	client = connect(config, () => {
		if (!pending) pending = setTimeout(refresh, 300);
	});
	timer = setInterval(refresh, 15000);
	refresh();
}
function stop() {
	if (visible.size) return;
	stopPreview();
	const old = client;
	client = null;
	old?.stop();
	clearInterval(timer);
	clearTimeout(pending);
	pending = null;
	cache.clear();
	held.clear();
	writeHealth();
}
function settings(settings) {
	if (config) return;
	if (existsSync(setup)) {
		const saved = JSON.parse(readFileSync(setup, "utf8"));
		if (
			!settings?.clients ||
			JSON.stringify(settings.clients.map((c) => c.credential.token)) !== JSON.stringify(saved.map((c) => c.credential.token))
		) {
			post("setGlobalSettings", plugin, { clients: saved });
			setTimeout(() => post("getGlobalSettings", plugin), 700);
			return;
		}
		unlinkSync(setup);
	}
	if (!settings?.clients?.length) {
		mode = "needs pairing";
		writeHealth();
		return;
	}
	config = settings.clients;
	mode = "paired";
	start();
}
function act(result, ctx) {
	if (result?.error) post("showAlert", ctx, {});
	if (result?.retry) client?.wake();
	if (result?.open) {
		const { env, id } = result.open;
		const link = "t3code://threads/" + encodeURIComponent(env) + "/" + encodeURIComponent(id);
		execFile("/usr/bin/open", [link], { timeout: 5000 }, (err) => {
			if (err) post("showAlert", ctx, {});
		});
	}
	draw();
}
function handle({ event, action, context: ctx, payload: p }) {
	if (event === "didReceiveGlobalSettings") {
		settings(p?.settings);
		return;
	}
	if (event === "systemDidWakeUp") {
		cache.clear();
		client?.wake();
		refresh();
		return;
	}
	if (event === "willAppear") {
		const dial = action.endsWith(".dial");
		const i = p.settings?.index ?? (dial ? p.coordinates?.column : p.coordinates?.row * 9 + p.coordinates?.column);
		if (!Number.isInteger(i) || i < 0 || i >= (dial ? 6 : 36)) return;
		visible.set(ctx, { dial, index: i });
		cache.delete(ctx);
		clearTimeout(stopDelay);
		start();
		if (!pending) pending = setTimeout(refresh, 60);
		return;
	}
	if (event === "willDisappear") {
		visible.delete(ctx);
		held.delete(ctx);
		cache.delete(ctx);
		if (flashes.delete(ctx)) syncFlashes();
		if (!visible.size) stopDelay = setTimeout(stop, 1200);
		return;
	}
	const v = visible.get(ctx);
	if (!v || !board.view) return;
	const i = v.index;
	if (event === "keyDown") {
		held.set(ctx, { at: Date.now(), key: displayKey(i) });
		return;
	}
	if (event === "keyUp") {
		const h = held.get(ctx);
		held.delete(ctx);
		if (h?.key?.type === "sample") {
			if (samples[h.key.slot] === h.key) samples[h.key.slot] = null;
			draw();
			return;
		}
		if (h) act(board.key(h.key, Date.now() - h.at >= 500), ctx);
		return;
	}
	if (event === "dialRotate") {
		board.rotate(i, p.ticks);
		draw();
	}
	if (event === "dialDown") {
		const { lists, pos } = board.view;
		held.set(ctx, { at: Date.now(), choice: lists[i][pos[i]] });
	}
	if (event === "dialUp") {
		const h = held.get(ctx);
		held.delete(ctx);
		if (i === 3) {
			if (h?.choice) act(board.key({ type: "chat", t: h.choice, key: h.choice.key }), ctx);
		} else if (h) act(board.press(i), ctx);
	}
	if (event === "touchTap") {
		board.touch(i);
		draw();
	}
}
sd.onopen = () => {
	sd.send(JSON.stringify({ event: arg("registerEvent"), uuid: plugin }));
	post("getGlobalSettings", plugin);
	writeHealth();
};
sd.onmessage = (e) => {
	try {
		handle(JSON.parse(e.data));
	} catch {
		health.errors++;
		writeHealth();
	}
};
sd.onclose = () => process.exit(0);
sd.onerror = () => process.exit(1);
