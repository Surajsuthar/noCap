import { randomInt, randomUUID } from "node:crypto";
import type { ChatCommand, ChatEvent } from "@/lib/chat-protocol";
import { eventStreamKey, makeRedisClient, runChatState } from "./redis";

const adjectives = ["Amber", "Curious", "Cosmic", "Quiet", "Swift", "Lucky"];
const animals = ["Otter", "Fox", "Panda", "Raven", "Lynx", "Moth"];
const configuredLimit = Number(process.env.CHAT_MAX_STREAMS);
const maxStreams =
	Number.isSafeInteger(configuredLimit) && configuredLimit > 0
		? configuredLimit
		: 2_000;
const heartbeatMs = 8_000;
const batchSize = 128;

type LocalStream = {
	send: (event: ChatEvent) => void;
	close: () => void;
};

const owner = randomUUID();
const streamKey = eventStreamKey(owner);
const streams = new Map<string, LocalStream>();
let reading = false;
let renewing = false;
let heartbeat: ReturnType<typeof setInterval> | undefined;
let cursor = "0-0";

export async function openSession(id: string, stream: LocalStream) {
	if (streams.size >= maxStreams) return false;

	streams.set(id, stream);
	try {
		await runChatState("reserve", id, owner);
		if (!streams.has(id)) return false;
		if (!heartbeat) {
			heartbeat = setInterval(() => void renewSessions(), heartbeatMs);
			heartbeat.unref();
		}
		if (!reading) void readEvents();
		return true;
	} catch {
		closeSession(id);
		throw new Error("Matchmaking storage unavailable.");
	}
}

export function closeSession(id: string) {
	const stream = streams.get(id);
	if (!stream) return;

	streams.delete(id);
	stream.close();
	void runChatState("leave", id).catch(() => {
		// The lease expires if Redis is temporarily unreachable.
	});

	if (!streams.size) {
		clearInterval(heartbeat);
		heartbeat = undefined;
	}
}

export async function handleCommand(command: ChatCommand, country?: string) {
	switch (command.type) {
		case "join": {
			const name =
				(command.mode === "voice"
					? ""
					: command.name.replace(/[\p{Cc}\p{Cf}]/gu, "").trim()) ||
				`${adjectives[randomInt(adjectives.length)]}${animals[randomInt(animals.length)]}${randomInt(100, 1000)}`;
			return runChatState("join", command.sessionId, "", name, [
				command.mode,
				country ?? "",
			]);
		}
		case "leave":
			return runChatState("leave", command.sessionId);
		case "skip":
			return runChatState("skip", command.sessionId, "", command.roomId);
		case "signal":
			return runChatState("signal", command.sessionId, "", command.roomId, [
				JSON.stringify(command.payload),
			]);
		case "message":
			return runChatState("message", command.sessionId, "", command.roomId, [
				command.text,
			]);
	}
}

async function renewSessions() {
	if (renewing) return;
	renewing = true;
	try {
		const ids = [...streams.keys()];
		for (let index = 0; index < ids.length; index += batchSize) {
			const expired = (await runChatState(
				"renew",
				"",
				owner,
				"",
				ids.slice(index, index + batchSize),
			)) as string[];
			for (const id of expired) closeSession(id);
		}
	} catch {
		for (const id of streams.keys()) closeSession(id);
	} finally {
		renewing = false;
	}
}

async function readEvents() {
	reading = true;
	const client = makeRedisClient();
	try {
		await client.connect();
		while (streams.size > 0) {
			const result = await client
				.withAbortSignal(AbortSignal.timeout(8_000))
				.xRead([{ key: streamKey, id: cursor }], { BLOCK: 4_000, COUNT: 256 });
			for (const batch of result ?? []) {
				for (const { id, message } of batch.messages) {
					cursor = id;
					const stream = streams.get(message.guest);
					if (!stream) continue;
					const event = JSON.parse(message.event) as
						| ChatEvent
						| { type: "closed" };
					if (event.type === "closed") closeSession(message.guest);
					else stream.send(event);
				}
			}
		}
	} catch {
		for (const id of streams.keys()) closeSession(id);
	} finally {
		if (client.isOpen) client.destroy();
		reading = false;
	}
}
