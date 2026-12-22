import { COLORS } from "./turnkey.mjs";
import { msg, count } from "./i18n.mjs";
import { labels } from "./board.mjs";
const palette = {
	INPUT: COLORS.question,
	ALLOW: COLORS.attention,
	FAILED: COLORS.error,
	WAIT: "#ffd685",
	LIVE: "#79c4ff",
	QUEUE: "#9db6fb",
	DONE: "#62e7a9",
	STOP: "#eeaa8f",
	IDLE: "#a9bbd0",
	OFFLINE: "#f89889",
	pin: "#ffd481",
	proj: "#72e1d7",
	nav: "#acbfe6",
	dim: "#9cacbf",
};
const bg = {
	INPUT: "#382258",
	ALLOW: "#492f14",
	FAILED: "#511f2c",
	WAIT: "#372b17",
	LIVE: "#123862",
	QUEUE: "#1b2740",
	DONE: "#11382f",
	pin: "#392d1c",
	proj: "#0d3338",
	nav: "#1c2c45",
};
const short = (name) => name?.replace(/[-_]/g, " ") || "";
const escape = (s) =>
	String(s ?? "")
		.replace(/\p{Cc}/gu, " ")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");
const svg = (w, h, s) =>
	'<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' + s + "</svg>";
const rect = (x, y, w, h, r, fill, stroke = "none", sw = 0) =>
	`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const weight = (c) => (/[ .,;:!|iIljt'1]/u.test(c) ? 0.34 : /[MW@%]|[^\x20-\x7e]/u.test(c) ? 0.94 : /[A-Z0-9]/u.test(c) ? 0.69 : 0.56);
const width = (s) => Array.from(s).reduce((n, c) => n + weight(c), 0);
function fit(s, em) {
	if (width(s) <= em) return s;
	let out = "";
	for (const c of s) {
		if (width(out) + weight(c) + 1 > em) break;
		out += c;
	}
	return out.trimEnd() + "…";
}
function lines(s, em, n) {
	const out = [];
	let str = s.replace(/\s+/g, " ").trim();
	while (str && out.length < n) {
		if (width(str) <= em || out.length === n - 1) {
			out.push(fit(str, em));
			break;
		}
		let chunk = "";
		for (const c of str) {
			if (width(chunk + c) > em) break;
			chunk += c;
		}
		if (str[chunk.length] !== " " && chunk.lastIndexOf(" ") >= chunk.length * 0.44) chunk = chunk.slice(0, chunk.lastIndexOf(" "));
		out.push(chunk.trim());
		str = str.slice(chunk.length).trimStart();
	}
	return out;
}
const txt = (x, y, s, size, color = COLORS.text, bold = 650, align = "middle") =>
	`<text x="${x}" y="${y}" text-anchor="${align}" fill="${color}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${bold}">${escape(s)}</text>`;
const age = (time, now) => {
	const n = Math.max(0, (now - time) / 60000);
	return n < 1
		? msg("now")
		: n < 60
			? msg("minute", Math.floor(n))
			: n < 1440
				? msg("hourAge", Math.floor(n / 60))
				: msg("dayAge", Math.floor(n / 1440));
};
export function keyArt(k, now = Date.now(), bright = false) {
	if (!k) return svg(144, 144, rect(0, 0, 144, 144, 10, "#05080c"));
	if (k.type === "page") {
		const color = k.disabled ? "#627286" : "#a5d8ff";
		const path = k.delta < 0 ? "M85 44 L56 72 L85 100" : "M59 44 L88 72 L59 100";
		return svg(
			144,
			144,
			rect(2, 2, 140, 140, 11, k.disabled ? "#0b111a" : "#112c48", color, k.disabled ? 0 : 2) +
				txt(72, 26, msg(k.delta < 0 ? "prev" : "next"), 17, color, 700) +
				'<path d="' +
				path +
				'" fill="none" stroke="' +
				color +
				'" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>' +
				(k.disabled ? "" : txt(72, 130, k.value, 18, color, 700)),
		);
	}
	const { t, p, m } = k;
	let tint = k.style,
		top = "",
		meta = "",
		title = "",
		subtitle = "",
		foot = "";
	if (t) {
		const dim = t.state === "DONE" && (!t.unseen || now - t.time >= 14400000 || k.recent) && !k.child;
		tint = dim ? "dim" : t.state;
		if (k.pin && ["IDLE", "DONE", "STOP"].includes(t.state) && !t.unseen) tint = "pin";
		top =
			(k.pin ? "★ " : "") +
			msg(k.child && t.state === "DONE" ? "DONE" : dim && t.unseen ? "UNREAD" : dim && k.recent ? "RECENT" : t.state);
		meta = t.badge || t.machine?.[0] || "?";
		title = t.name;
		subtitle = k.child ? t.provider : t.projectAlias || short(t.projectName);
		const n = t.children.length;
		const children = t.running ? t.running + "/" + Math.max(n, t.running) : n ? "+" + n : "";
		foot = (t.failed ? "!" + t.failed + "  " : "") + age(t.time, now) + (children ? "  " + children : "");
		if (t.state === "OFFLINE") foot = t.machine;
	} else if (p) {
		tint = p.online ? "proj" : "dim";
		top = msg("PROJECT");
		meta = p.sources.length > 1 ? "×" + p.sources.length : p.badge || p.machine?.[0];
		title = p.alias || short(p.name);
		foot = p.online ? msg("open", p.active.length) : msg("offline");
		subtitle = p.attention ? count(p.attention, "alert") : p.working ? msg("live", p.working) : msg("past", p.history.length);
	} else if (m) {
		tint = m.state === "ready" ? "proj" : "FAILED";
		top = msg("MACHINE");
		title = m.label;
		foot = m.state === "ready" ? msg("open", k.total) : msg("offline");
	} else {
		top = msg(k.type === "inbox" ? "INBOX" : k.type === "empty" ? "QUIET" : "NAV");
		title = k.note;
		foot = k.value;
	}
	const lit = bright && k.flash;
	const fill = lit ? (k.flash === "FAILED" ? "#ff6066" : "#ffda39") : bg[tint] || "#131c29";
	const c = lit ? "#15121a" : palette[tint] || palette.dim;
	const ink = lit ? c : COLORS.text;
	let art =
		rect(0, 0, 144, 144, 10, fill) +
		rect(3, 3, 138, 138, 10, "none", k.selected ? "#ffffff" : c, k.selected ? 6 : tint === "dim" ? 0 : 2);
	art += txt(10, 24, fit(top, 6.6), 16, c, 700, "start") + txt(133, 24, meta || "", 16, c, 700, "end");
	if (subtitle) art += txt(72, 46, fit(subtitle, 7.1), 17, c, 600);
	const size = t ? 19 : 21;
	const parts = lines(title, 125 / size, 3);
	const mid = subtitle ? 83 : 73;
	parts.forEach((line, j) => (art += txt(72, mid + 6 + (j - (parts.length - 1) / 2) * (size + 1), line, size, ink)));
	art += txt(72, 132, fit(foot, 7.5), 16, tint === "dim" ? "#bac9db" : c);
	return svg(144, 144, art);
}
export function dialArt(d, i) {
	const color = palette[d.color] || palette.nav;
	const size = width(d.title) > 11 ? 16 : 18;
	const parts = lines(d.title, 182 / size, 2);
	let art = rect(0, 0, 200, 100, 0, "#101821") + rect(0, 0, 200, 4, 0, color) + rect(199, 0, 1, 100, 0, "#415063");
	art +=
		txt(9, 22, msg(labels[i]).toUpperCase(), 13, color, 700, "start") + txt(191, 22, fit(d.left, 7.65), 13, "#d0ddec", 600, "end");
	parts.forEach((s, j) => (art += txt(9, 56 + (j - (parts.length - 1) / 2) * 19, s, size, "#ffffff", 700, "start")));
	art += txt(9, 90, fit(d.detail || "", 12.5), 14, color, 600, "start");
	return svg(200, 100, art);
}
export const imageUri = (art) => "data:image/svg+xml;base64," + Buffer.from(art).toString("base64");
