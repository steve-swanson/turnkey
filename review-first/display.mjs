// Names are presentation only. Pairing, identity and deep links always use the T3 environment ID.
const text = (value) => (typeof value === "string" ? value.trim() : "");
const lookup = (table, key) => (table && Object.hasOwn(table, key) ? text(table[key]) : "");

export function displayMachines(machines, settings = {}) {
	const { machineOrder = [], machineAliases, badges } = settings;
	const ordered = machines
		.map((machine) => {
			const { id, label } = machine;
			const find = (table) => lookup(table, id) || lookup(table, label);
			const index = machineOrder.findIndex((key) => key === id || key === label);
			return {
				...machine,
				label: find(machineAliases) || label,
				badge: Array.from(find(badges))[0],
				rank: index < 0 ? machineOrder.length : index,
			};
		})
		.sort((a, b) => a.rank - b.rank || Number(!!b.local) - Number(!!a.local));
	const used = new Set();
	for (const m of ordered) {
		const initials = m.label.toUpperCase().match(/[\p{L}\p{N}]/gu) || [];
		const choices = [m.badge, m.local && "L", ...initials, ..."1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
		m.badge = choices.find((c) => c && !used.has(c)) || String(used.size + 1);
		used.add(m.badge);
	}
	return ordered;
}

export function validateDisplay(settings) {
	if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw Error("Invalid display settings");
	for (const name of ["machineAliases", "projectAliases", "badges"]) {
		const value = settings[name];
		if (
			value !== undefined &&
			(!value || typeof value !== "object" || Array.isArray(value) || Object.values(value).some((v) => !text(v)))
		)
			throw Error("Invalid " + name);
	}
	if (settings.machineOrder !== undefined && (!Array.isArray(settings.machineOrder) || settings.machineOrder.some((v) => !text(v))))
		throw Error("Invalid machineOrder");
	if (settings.motion !== undefined && typeof settings.motion !== "boolean") throw Error("Invalid motion");
	return settings;
}
