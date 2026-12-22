import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync, writeFileSync, renameSync, existsSync, rmSync } from "node:fs";
import { RpcSocket, socketUrl, findLocalEnvironment, redeemPairingCode } from "./turnkey.mjs";
import { options, selectPeers } from "./discovery.mjs";

const desktopCLI = join(homedir(), ".t3/bin/t3");
const cli = (...args) =>
	execFileSync(process.env.T3_CLI || (existsSync(desktopCLI) ? desktopCLI : "t3"), args, {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"],
		timeout: 30000,
	});
const read = "orchestration:read";
const label = "Review First • Stream Deck";
const dir = join(homedir(), "Library/Application Support/Review First");
const file = join(dir, "setup.json");
const issue = (scopes, ttl, name) =>
	JSON.parse(
		cli("auth", "session", "issue", ...scopes.flatMap((scope) => ["--scope", scope]), "--ttl", ttl, "--label", name, "--json"),
	);
const revoke = (id) => cli("auth", "session", "revoke", id);

function openRpc(local, credential) {
	return new Promise((resolve, reject) => {
		const rpc = new RpcSocket({
			authorize: () => socketUrl(local.url, credential, fetch),
			socket: (url) => new WebSocket(url),
			onState: (s) => {
				if (s.kind === "retrying" || (s.kind === "stopped" && s.error)) {
					rpc.stop();
					reject(Error("Unable to open pairing session"));
				}
			},
			onOpen: () => resolve(rpc),
		});
		rpc.start();
	});
}

async function pairPeer(rpc, environmentId) {
	const result = await rpc.request("peerLinks.pairClient", { environmentId }, 30000);
	if (result.type !== "credential") throw Error("Pairing unavailable");
	const url = new URL(result.urls.find((u) => u.startsWith("https://"))).origin;
	const meta = await (
		await fetch(url + "/.well-known/t3/environment", { redirect: "error", signal: AbortSignal.timeout(10000) })
	).json();
	if (meta.environmentId !== environmentId) throw Error("Unexpected environment");
	// Turnkey normally asks for interactive scopes. This dashboard only reads the shell.
	const credential = await redeemPairingCode(
		url,
		result.credential,
		(u, o) => {
			if (o?.body instanceof URLSearchParams) o.body.set("scope", read);
			return fetch(u, { ...o, redirect: "error" });
		},
		Date.now(),
		[],
		label,
	);
	if (credential.environmentId !== environmentId || credential.scopes.join(" ") !== read) throw Error("Unexpected permission");
	return { url, label: credential.label, credential };
}

async function main() {
	const args = options(process.argv.slice(2));
	const local = await findLocalEnvironment(fetch);
	if (!local) throw Error("T3 is unavailable");
	const info = await (
		await fetch(local.url + "/.well-known/t3/environment", { redirect: "error", signal: AbortSignal.timeout(5000) })
	).json();
	if (info.environmentId !== local.environmentId) throw Error("Unexpected local environment");
	const links = args.list || args.all || args.peer.length ? JSON.parse(cli("environment", "list", "--json")) : [];
	if (args.list) {
		console.table([
			{ label: info.label, environmentId: local.environmentId, status: "local" },
			...links.map(({ label, environmentId, status }) => ({ label, environmentId, status })),
		]);
		return;
	}
	const peers = selectPeers(links, args);
	if (existsSync(file)) {
		console.error("A setup is pending. Start Stream Deck and select Review First to finish importing it.");
		process.exitCode = 1;
		return;
	}
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const clients = [];
	if (peers.length) {
		const temp = issue([read, "access:write"], "3m", "Review First • one-time pairing");
		let rpc;
		try {
			rpc = await openRpc(local, { ...temp, environmentId: local.environmentId });
			for (const peer of peers) {
				try {
					clients.push(await pairPeer(rpc, peer.environmentId));
				} catch {
					console.error("Could not pair", peer.label);
				}
			}
		} finally {
			rpc?.stop();
			revoke(temp.sessionId);
		}
	}
	const session = issue([read], "30d", label);
	const staging = file + "." + process.pid;
	try {
		if (session.scopes.join(" ") !== read) throw Error("Unexpected local permission");
		clients.unshift({
			url: local.url,
			local: true,
			label: info.label,
			credential: {
				environmentId: local.environmentId,
				label: info.label,
				token: session.token,
				expiresAt: Date.parse(session.expiresAt),
				scopes: session.scopes,
			},
		});
		writeFileSync(staging, JSON.stringify(clients), { mode: 0o600, flag: "wx" });
		renameSync(staging, file);
	} catch (error) {
		rmSync(staging, { force: true });
		revoke(session.sessionId);
		throw error;
	}
	console.log("Ready to import", clients.length, "read-only session(s).");
	if (clients.length !== peers.length + 1) process.exitCode = 1;
}

main().catch(() => {
	console.error(
		"Pairing failed. Check that T3 Code and its CLI are available. Use --list to verify reachable machines and their IDs.",
	);
	process.exitCode = 1;
});
