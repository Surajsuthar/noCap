import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const clientDir = new URL("../", import.meta.url);
const nextBinary = new URL(
	"../node_modules/next/dist/bin/next",
	import.meta.url,
);
const localhost = "127.0.0.1";

function freePort() {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.once("error", reject);
		server.listen(0, localhost, () => {
			const { port } = server.address();
			server.close((error) => (error ? reject(error) : resolve(port)));
		});
	});
}

async function until(predicate, message, timeout = 10_000) {
	const deadline = Date.now() + timeout;
	while (Date.now() < deadline) {
		try {
			if (await predicate()) return;
		} catch {
			// Services may still be starting or shutting down.
		}
		await delay(100);
	}
	assert.fail(message);
}

function launch(t, command, args, env = process.env) {
	const child = spawn(command, args, {
		cwd: clientDir,
		env,
		stdio: ["ignore", "ignore", "inherit"],
	});
	t.after(() => child.kill());
	return child;
}

async function command(origin, data, expected = 204, country) {
	const response = await fetch(`${origin}/api/chat`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			...(country && { "CF-IPCountry": country }),
		},
		body: JSON.stringify(data),
		signal: AbortSignal.timeout(10_000),
	});
	assert.equal(response.status, expected, data.type);
}

async function online(origin) {
	const response = await fetch(`${origin}/api/chat/presence`, {
		signal: AbortSignal.timeout(2_000),
	});
	assert.equal(response.status, 200);
	return (await response.json()).online;
}

async function guest(t, streamOrigin, commandOrigin, name, mode, country) {
	const connection = new AbortController();
	t.after(() => connection.abort());
	const response = await fetch(`${streamOrigin}/api/chat`, {
		headers: { Accept: "text/event-stream" },
		signal: AbortSignal.any([connection.signal, AbortSignal.timeout(100_000)]),
	});
	assert.equal(response.status, 200);
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let pending = "";

	async function event(type) {
		for (;;) {
			let delimiter = pending.indexOf("\n\n");
			while (delimiter !== -1) {
				const line = pending.slice(0, delimiter);
				pending = pending.slice(delimiter + 2);
				if (line.startsWith("data: ")) {
					const data = JSON.parse(line.slice(6));
					if (data.type === type) return data;
				}
				delimiter = pending.indexOf("\n\n");
			}
			const { value, done } = await reader.read();
			assert.equal(done, false, `Stream closed waiting for ${type}`);
			pending += decoder.decode(value, { stream: true });
		}
	}

	const { sessionId } = await event("ready");
	const send = (data, expected) =>
		command(commandOrigin, { ...data, sessionId }, expected, country);
	await send({ type: "join", name, mode, country: "US" });
	return { event, send };
}

test(
	"shared matchmaking, presence, and lease recovery across two Next.js instances",
	{
		timeout: 110_000,
	},
	async (t) => {
		const redisPort = await freePort();
		launch(t, process.env.REDIS_SERVER ?? "redis-server", [
			"--bind",
			localhost,
			"--port",
			String(redisPort),
			"--save",
			"",
			"--appendonly",
			"no",
		]);
		const env = {
			...process.env,
			REDIS_URL: `redis://${localhost}:${redisPort}`,
			CHAT_REDIS_PREFIX: "nocap-integration",
		};
		const nodes = await Promise.all(
			Array.from({ length: 2 }, async () => {
				const port = await freePort();
				const child = launch(
					t,
					process.execPath,
					[nextBinary.pathname, "start", "-H", localhost, "-p", String(port)],
					env,
				);
				const origin = `http://${localhost}:${port}`;
				await until(
					async () => (await online(origin)) === 0,
					"Next.js and Redis should start",
				);
				return { origin, child };
			}),
		);
		const [a, b] = nodes;

		const texter = await guest(t, a.origin, b.origin, "Writer", "text");
		const caller = await guest(
			t,
			b.origin,
			a.origin,
			"Private name",
			"voice",
			"JP",
		);
		assert.equal((await texter.event("waiting")).name, "Writer");
		assert.notEqual((await caller.event("waiting")).name, "Private name");

		const first = await guest(t, a.origin, b.origin, "Ava", "video", "IN");
		const second = await guest(t, b.origin, a.origin, "Ben");
		const [firstMatch, secondMatch] = await Promise.all([
			first.event("matched"),
			second.event("matched"),
		]);
		assert.equal(firstMatch.roomId, secondMatch.roomId);
		assert.equal(firstMatch.peerName, "Ben");
		assert.equal(firstMatch.country, "IN");
		assert.equal(firstMatch.peerCountry, undefined);
		assert.equal(secondMatch.peerName, "Ava");
		assert.equal(secondMatch.peerCountry, "IN");
		assert.notEqual(firstMatch.initiator, secondMatch.initiator);
		await until(
			async () =>
				(await online(a.origin)) === 4 && (await online(b.origin)) === 4,
			"Both replicas should count waiting guests and guests in a call",
		);

		const signal = {
			kind: "offer",
			description: { type: "offer", sdp: "v=0\r\n" },
		};
		await first.send({
			type: "signal",
			roomId: firstMatch.roomId,
			payload: signal,
		});
		assert.deepEqual((await second.event("signal")).payload, signal);

		const otherTexter = await guest(t, b.origin, a.origin, "Reader", "text");
		const otherCaller = await guest(
			t,
			a.origin,
			b.origin,
			"Another private name",
			"voice",
		);
		const [textMatch, otherTextMatch, voiceMatch, otherVoiceMatch] =
			await Promise.all([
				texter.event("matched"),
				otherTexter.event("matched"),
				caller.event("matched"),
				otherCaller.event("matched"),
			]);
		assert.equal(textMatch.peerName, "Reader");
		assert.equal(otherTextMatch.roomId, textMatch.roomId);
		assert.equal(otherVoiceMatch.roomId, voiceMatch.roomId);
		assert.equal(otherVoiceMatch.peerCountry, "JP");
		assert.notEqual(voiceMatch.peerName, "Another private name");
		assert.notEqual(otherVoiceMatch.peerName, "Private name");
		const message = {
			type: "message",
			roomId: textMatch.roomId,
			text: "Hello from the other replica!",
		};
		await texter.send(message);
		const [echo, received] = await Promise.all([
			texter.event("message"),
			otherTexter.event("message"),
		]);
		assert.equal(echo.own, true);
		assert.deepEqual(received, { ...echo, own: false });
		assert.equal(received.text, message.text);
		await texter.send(
			{ type: "signal", roomId: textMatch.roomId, payload: signal },
			409,
		);
		await caller.send({ ...message, roomId: voiceMatch.roomId }, 409);
		await caller.send(
			{
				type: "signal",
				roomId: voiceMatch.roomId,
				payload: {
					kind: "offer",
					description: {
						type: "offer",
						sdp: "v=0\r\nm=audio 9\r\nm=video 9\r\n",
					},
				},
			},
			409,
		);
		await texter.send({ type: "skip", roomId: textMatch.roomId });
		await texter.send(message, 409);
		await Promise.all(
			[texter, otherTexter, caller, otherCaller].map((guest) =>
				guest.send({ type: "leave" }),
			),
		);

		const third = await guest(t, a.origin, b.origin, "Chi");
		await third.event("waiting");
		await first.send({ type: "skip", roomId: firstMatch.roomId });
		assert.equal((await second.event("waiting")).hasPreviousMatch, true);
		assert.equal((await first.event("matched")).peerName, "Chi");
		assert.equal((await third.event("matched")).peerName, "Ava");
		await Promise.all([
			first.send({ type: "leave" }),
			second.send({ type: "leave" }),
			third.send({ type: "leave" }),
		]);
		await until(
			async () => (await online(a.origin)) === 0,
			"Explicit leaves should clear presence",
		);

		const count = Number(process.env.CHAT_TEST_GUESTS ?? 128);
		assert.ok(Number.isInteger(count) && count > 0 && count % 2 === 0);
		const started = performance.now();
		const paired = await Promise.all(
			Array.from({ length: count }, async (_, index) => {
				const connection = await guest(
					t,
					nodes[index % 2].origin,
					nodes[(index + 1) % 2].origin,
					`Guest ${index}`,
				);
				return { connection, match: await connection.event("matched") };
			}),
		);
		const rooms = new Map();
		for (const { match } of paired) {
			const peers = rooms.get(match.roomId) ?? [];
			peers.push(match);
			rooms.set(match.roomId, peers);
		}
		assert.equal(rooms.size, count / 2);
		for (const peers of rooms.values()) {
			assert.equal(peers.length, 2);
			assert.equal(peers[0].name, peers[1].peerName);
			assert.equal(peers[1].name, peers[0].peerName);
		}
		t.diagnostic(
			`${count} concurrent guests paired in ${Math.round(performance.now() - started)} ms`,
		);
		await until(
			async () => (await online(b.origin)) === count,
			"Online count should include every joined guest",
		);
		await Promise.all(
			paired.map(({ connection }) => connection.send({ type: "leave" })),
		);
		await until(
			async () => (await online(b.origin)) === 0,
			"All test guests should have left",
		);

		const lost = await guest(t, a.origin, b.origin, "Lost");
		const survivor = await guest(t, b.origin, b.origin, "Survivor");
		await Promise.all([lost.event("matched"), survivor.event("matched")]);
		a.child.kill("SIGKILL");
		assert.equal((await survivor.event("waiting")).hasPreviousMatch, true);
		await until(
			async () => (await online(b.origin)) === 1,
			"Dead replica guest should expire",
		);
		const replacement = await guest(t, b.origin, b.origin, "Replacement");
		assert.equal((await survivor.event("matched")).peerName, "Replacement");
		assert.equal((await replacement.event("matched")).peerName, "Survivor");
	},
);
