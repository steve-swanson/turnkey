import { test } from "node:test";
import assert from "node:assert/strict";
import { WebSocketServer } from "ws";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
// Exercise the installed wire format with simulated Stream Deck/T3 hosts. No real credentials or T3 launches.
test(
	"Stream Deck receives bounded page buttons and alternating alert images until T3 clears the request",
	{ timeout: 12000 },
	async (context) => {
		const dir = mkdtempSync(join(tmpdir(), "review-test-"));
		const support = join(dir, "Library/Application Support/Review First");
		mkdirSync(support, { recursive: true });
		writeFileSync(join(support, "preview-until"), String(Date.now() + 60000));
		const server = createServer((req, res) => {
			res.setHeader("content-type", "application/json");
			res.end(
				JSON.stringify(
					req.url.includes("well-known")
						? { environmentId: "sim", orchestrationProtocolVersion: 2, label: "This Mac" }
						: { ticket: "fake" },
				),
			);
		});
		server.listen(0, "127.0.0.1");
		await once(server, "listening");
		const t3 = new WebSocketServer({ server });
		const deck = new WebSocketServer({ port: 0, host: "127.0.0.1" });
		await once(deck, "listening");
		const hosts = [
			{
				url: "http://127.0.0.1:" + server.address().port,
				label: "Old label",
				credential: { environmentId: "sim", token: "fake" },
			},
		];
		let updateThread;
		t3.on("connection", (ws) =>
			ws.on("message", (data) => {
				const f = JSON.parse(data);
				if (f._tag !== "Request") return;
				assert.equal(f.tag, "orchestration.subscribeShell");
				const t = {
					id: "1",
					projectId: "p",
					status: "completed",
					latestRunCompletedAt: new Date().toISOString(),
					title: "Parent result",
					providerInstanceId: "codex",
				};
				let sequence = 10;
				updateThread = (patch) =>
					ws.send(
						JSON.stringify({
							_tag: "Chunk",
							requestId: f.id,
							values: [
								{
									kind: "thread.updated",
									sequence: ++sequence,
									location: "active",
									thread: { ...t, ...patch },
								},
							],
						}),
					);
				ws.send(
					JSON.stringify({
						_tag: "Chunk",
						requestId: f.id,
						values: [
							{
								kind: "snapshot",
								snapshot: {
									snapshotSequence: 10,
									projects: [
										{ id: "p", title: "Test" },
										...Array.from({ length: 56 }, (_, i) => ({ id: "project" + i, title: "Example " + i })),
									],
									threads: [
										t,
										{
											...t,
											id: "2",
											title: "Child result",
											lineage: { relationshipToParent: "subagent", parentThreadId: "1" },
										},
									],
								},
							},
						],
					}),
				);
			}),
		);
		const uuid = "com.steveswanson.reviewfirst";
		const child = spawn(
			process.execPath,
			[uuid + ".sdPlugin/plugin.js", "-port", String(deck.address().port), "-pluginUUID", uuid, "-registerEvent", "registerPlugin"],
			{ env: { ...process.env, HOME: dir } },
		);
		context.after(() => {
			child.kill();
			for (const h of [deck, t3]) {
				for (const s of h.clients) s.terminate();
				h.close();
			}
			server.close();
			rmSync(dir, { recursive: true, force: true });
		});
		const [sd] = await once(deck, "connection");
		const latest = new Map();
		const frames = [];
		const send = (event, context, payload = {}, action) => sd.send(JSON.stringify({ event, context, payload, action }));
		sd.on("message", (data) => {
			const f = JSON.parse(data);
			if (f.event === "getGlobalSettings") {
				send("didReceiveGlobalSettings", uuid, { settings: { clients: hosts } });
				for (const type of ["key", "dial"])
					for (let i = 0; i < (type === "key" ? 36 : 6); i++)
						send("willAppear", type + i, { settings: { index: i } }, uuid + "." + type);
			}
			const art = f.payload?.canvas || f.payload?.image;
			if (art) {
				latest.set(f.context, Buffer.from(art.split(",")[1], "base64").toString());
				frames.push(f.context);
			}
		});
		async function until(k, txt) {
			for (let n = 0; n < 100; n++) {
				if (latest.get(k)?.includes(txt)) return;
				await delay(20);
			}
			assert.fail(k + " missing " + txt);
		}
		await until("key0", ">INPUT<");
		await until("key1", ">ALLOW<");
		await until("key2", ">FAILED<");
		send("keyDown", "key0");
		send("keyUp", "key0");
		await until("key0", "Parent");
		updateThread({ pendingRuntimeRequest: { kind: "user_input", createdAt: new Date().toISOString() } });
		await until("key0", ">INPUT<");
		await until("key1", "#05080c");
		await until("key2", "#05080c");
		updateThread({});
		await until("key0", ">DONE<");
		assert.equal(latest.size, 42);
		for (const [i, initial, selected] of [
			[0, "All states", "Needs input"],
			[1, "Any time", "Last hour"],
			[4, "All providers", "Codex"],
		]) {
			const dial = "dial" + i;
			await until(dial, initial);
			send("dialRotate", dial, { ticks: 1 });
			await until(dial, ">" + selected + "<");
			send("dialDown", dial);
			send("dialUp", dial);
			await until(dial, initial);
		}
		await until("dial2", "All machines");
		send("dialRotate", "dial2", { ticks: 1 });
		await until("dial2", ">This Mac<");
		send("dialDown", "dial2");
		send("dialUp", "dial2");
		await until("dial2", "All machines");
		send("keyDown", "key0");
		await delay(560);
		send("keyUp", "key0");
		await until("key0", "Child");
		send("keyDown", "key32");
		send("keyUp", "key32");
		await until("key0", "Parent");
		send("touchTap", "dial5");
		await until("key0", "PROJECT");
		await until("key35", "Page 2");
		assert.doesNotMatch(latest.get("key34"), /Page |1 \/ 1/);
		send("keyDown", "key34");
		send("keyUp", "key34");
		send("keyDown", "key35");
		send("keyUp", "key35");
		await until("key32", "2 / 3");
		await until("key35", "Page 3");
		await until("key34", "Page 1");
		send("keyDown", "key35");
		send("keyUp", "key35");
		await until("key34", "Page 2");
		await until("key35", "#627286");
		assert.doesNotMatch(latest.get("key35"), /Page |1 \/ 1/);
		send("keyDown", "key35");
		send("keyUp", "key35");
		send("keyDown", "key34");
		send("keyUp", "key34");
		await until("key32", "2 / 3");
		send("keyDown", "key34");
		send("keyUp", "key34");
		await until("key32", "1 / 3");
		send("dialDown", "dial5");
		send("dialUp", "dial5");
		await until("key0", "Parent");
		updateThread({ pendingRuntimeRequest: { kind: "user_input", createdAt: new Date().toISOString() } });
		await until("key0", "#ffda39");
		frames.length = 0;
		await until("key0", "#382258");
		await until("key0", "#ffda39");
		assert.deepEqual(frames, ["key0", "key0"]);
		updateThread({ status: "failed" });
		await until("key0", "#ff6066");
		await until("key0", "#511f2c");
		updateThread({ status: "completed" });
		await until("key0", ">DONE<");
		frames.length = 0;
		await delay(800);
		assert.deepEqual(frames, []);
	},
);
