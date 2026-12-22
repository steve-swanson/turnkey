import { msg } from "./i18n.mjs";
import { isLive, ready } from "./model.mjs";

const status = [
	["allStates", () => true],
	["input", (t) => t.state === "INPUT" || t.state === "ALLOW"],
	["working", (t) => t.state === "LIVE"],
	["waiting", (t) => t.state === "WAIT" || t.state === "QUEUE"],
	["results", ready],
	["failed", (t) => t.state === "FAILED"],
	["done", (t) => t.state === "DONE"],
];
const windows = [0, 1, 4, 12, 24, 72, 168];
export const filterDials = [0, 1, 4];
export function filterOptions(model) {
	const providers = new Set();
	for (const t of model.all.values()) if (t.online && t.provider) providers.add(t.provider);
	return {
		0: status.map(([name, test]) => ({ name: msg(name), test })),
		1: windows.map((hours) => ({
			name:
				hours === 0
					? msg("anyTime")
					: hours === 1
						? msg("hour")
						: hours === 168
							? msg("week")
							: hours === 72
								? msg("days", 3)
								: msg("hours", hours),
			test: (t) => !hours || Math.max(t.sent, t.time) >= model.now - hours * 3600000 || isLive(t),
		})),
		4: [
			{ name: msg("providers"), test: () => true },
			...[...providers].sort().map((name) => ({ name, test: (t) => t.provider === name })),
		],
	};
}
export function applyFilters(source, matches) {
	const active = source.active.filter(matches);
	return {
		...source,
		active,
		projects: source.projects
			.map((p) => {
				const active = p.active.filter(matches);
				const history = p.history.filter(matches);
				return {
					...p,
					active,
					history,
					working: active.filter(isLive).length,
					attention: active.filter((t) => source.alerts.includes(t)).length,
				};
			})
			.filter((p) => p.active.length || p.history.length),
		recent: source.recent.filter(matches),
		running: source.running.filter(matches),
		alerts: source.alerts.filter(matches),
		done: source.done.filter(matches),
		history: source.history.filter(matches),
	};
}
