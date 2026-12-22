import { parseArgs } from "node:util";

export function options(args) {
	const { values } = parseArgs({
		args,
		options: {
			list: { type: "boolean" },
			all: { type: "boolean" },
			peer: { type: "string", multiple: true, default: [] },
		},
	});
	if ([values.list, values.all, values.peer.length].filter(Boolean).length > 1) throw Error("Choose --list, --all or --peer");
	return values;
}

export function selectPeers(links, { all, peer }) {
	const available = links.filter((link) => link.status === "reachable");
	if (all) return available;
	return [
		...new Set(
			peer.map((key) => {
				const byId = available.find((m) => m.environmentId === key);
				if (byId) return byId;
				const named = available.filter((m) => m.label === key);
				if (named.length !== 1) throw Error("Use --list and select a reachable environment by ID");
				return named[0];
			}),
		),
	];
}
