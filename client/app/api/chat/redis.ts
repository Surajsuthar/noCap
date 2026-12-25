import { randomUUID } from "node:crypto";
import { createClient, defineScript } from "redis";
import { CHAT_STATE_SCRIPT } from "./matchmaking-script";

const url = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
const prefix = `${process.env.CHAT_REDIS_PREFIX ?? "nocap"}:{chat-v1}:`;

export function makeRedisClient() {
	return createClient({
		url,
		RESP: 2,
		disableOfflineQueue: true,
		socket: {
			connectTimeout: 1_500,
			reconnectStrategy: (retries) =>
				retries >= 2 ? false : 150 * (retries + 1),
		},
		scripts: {
			chatState: defineScript({
				NUMBER_OF_KEYS: 0,
				SCRIPT: CHAT_STATE_SCRIPT,
				parseCommand(parser, ...args: string[]) {
					parser.push(...args);
				},
				transformReply(reply) {
					return reply as number | string[];
				},
			}),
		},
	}).on("error", () => {
		// Route and stream operations handle Redis failures when they occur.
	});
}

type RedisClient = ReturnType<typeof makeRedisClient>;
type RedisConnection = { client: RedisClient; connected: Promise<unknown> };

const globals = globalThis as typeof globalThis & {
	nocapRedis?: RedisConnection;
};

async function redisConnection() {
	if (!globals.nocapRedis?.client.isOpen) {
		const client = makeRedisClient();
		const connected = client.connect();
		globals.nocapRedis = { client, connected };
		void connected.catch(() => {
			if (globals.nocapRedis?.client === client) globals.nocapRedis = undefined;
		});
	}
	const { client, connected } = globals.nocapRedis;
	await connected;
	return client;
}

export async function runChatState(
	command: string,
	id = "",
	owner = "",
	value = "",
	extra: string[] = [],
) {
	const client = await redisConnection();
	return client
		.withAbortSignal(AbortSignal.timeout(3_000))
		.chatState(prefix, command, id, owner, value, randomUUID(), ...extra);
}

export function eventStreamKey(owner: string) {
	return `${prefix}events:${owner}`;
}
