import { RpcSocket, socketUrl, findLocalEnvironment, applyShellItem } from "./turnkey.mjs";
export function connect(configs, change) {
	const machines = configs.map((c) => ({
		id: c.credential.environmentId,
		label: c.credential.label || c.label,
		local: c.local,
		state: "connecting",
	}));
	const sockets = configs.map((c, i) => {
		const m = machines[i];
		const rpc = new RpcSocket({
			authorize: async () => {
				if (c.local) {
					const v = await findLocalEnvironment(fetch);
					if (v?.environmentId === m.id) c.url = v.url;
				}
				return socketUrl(c.url, c.credential, fetch, (label) => {
					if (label) m.label = label;
				});
			},
			socket: (u) => new WebSocket(u),
			onState: (s) => {
				m.state = s.kind === "open" ? "loading" : s.kind;
				change(machines);
			},
		});
		rpc.subscribe(
			"orchestration.subscribeShell",
			() => ({ requestCompletionMarker: true }),
			(item) => {
				const before = m.shell;
				m.shell = applyShellItem(m.shell, item);
				if (m.shell && item.kind === "snapshot" && item.resolvedRepositoryIdentityRoots) {
					for (const p of item.snapshot.projects) m.shell.projects.set(p.id, p);
				}
				if (!m.shell) return;
				if (item.kind === "snapshot" || item.kind === "synchronized") m.state = "ready";
				if (before !== m.shell || item.kind === "snapshot") change(machines);
			},
			{ persistent: true, onEnd: (e) => rpc.drop(e ?? new Error("stream ended")) },
		);
		rpc.start();
		return rpc;
	});
	return {
		machines,
		stop: () => sockets.forEach((s) => s.stop()),
		wake: () => sockets.forEach((s) => s.wake()),
	};
}
