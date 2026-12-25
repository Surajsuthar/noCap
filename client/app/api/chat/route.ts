import { isCountryCode } from "@/lib/countries";
import { randomUUID } from "node:crypto";
import {
	type ChatEvent,
	chatCommand,
	MAX_CHAT_REQUEST_BYTES,
} from "@/lib/chat-protocol";
import { closeSession, handleCommand, openSession } from "./matchmaking";

export const runtime = "nodejs";

export async function GET(request: Request) {
	if (request.headers.get("sec-fetch-site") === "cross-site") {
		return new Response(null, { status: 403 });
	}
	if (!request.headers.get("accept")?.includes("text/event-stream")) {
		return new Response(null, { status: 406 });
	}

	const encoder = new TextEncoder();
	const sessionId = randomUUID();
	let controller!: ReadableStreamDefaultController<Uint8Array>;
	let closed = false;
	const stream = new ReadableStream<Uint8Array>(
		{
			start(streamController) {
				controller = streamController;
			},
			cancel() {
				closeSession(sessionId);
			},
		},
		{ highWaterMark: 128 },
	);

	function write(value: string) {
		if (closed) return;
		if ((controller.desiredSize ?? 0) <= 0) {
			queueMicrotask(dispose);
			return;
		}
		controller.enqueue(encoder.encode(value));
	}

	function send(event: ChatEvent) {
		if (event.type === "waiting" || event.type === "matched")
			clearTimeout(joinTimeout);
		write(`data: ${JSON.stringify(event)}\n\n`);
	}

	function dispose() {
		closeSession(sessionId);
	}

	function close() {
		if (closed) return;
		closed = true;
		clearInterval(heartbeat);
		clearTimeout(joinTimeout);
		request.signal.removeEventListener("abort", dispose);
		try {
			controller.close();
		} catch {
			// The HTTP response may already have been canceled.
		}
	}

	const heartbeat = setInterval(() => write(": heartbeat\n\n"), 15_000);
	const joinTimeout = setTimeout(dispose, 12_000);
	request.signal.addEventListener("abort", dispose, { once: true });
	try {
		if (
			request.signal.aborted ||
			!(await openSession(sessionId, { send, close }))
		) {
			close();
			return new Response(null, { status: 503 });
		}
	} catch {
		close();
		return new Response(null, { status: 503 });
	}

	send({ type: "ready", sessionId });
	return new Response(stream, {
		headers: {
			"Content-Type": "text/event-stream; charset=utf-8",
			"Cache-Control": "no-cache, no-transform",
			"X-Accel-Buffering": "no",
		},
	});
}

function requestCountry(headers: Headers) {
	for (const header of [
		"cf-ipcountry",
		"x-vercel-ip-country",
		"x-country-code",
	]) {
		const code = headers.get(header)?.trim().toUpperCase();
		if (code && isCountryCode(code)) return code;
	}
}

export async function POST(request: Request) {
	if (request.headers.get("sec-fetch-site") === "cross-site") {
		return new Response(null, { status: 403 });
	}
	if (
		request.headers.get("content-type")?.split(";")[0] !== "application/json"
	) {
		return new Response(null, { status: 415 });
	}

	const reader = request.body?.getReader();
	if (!reader) return new Response(null, { status: 400 });

	const decoder = new TextDecoder();
	let size = 0;
	let body = "";
	let data: unknown;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > MAX_CHAT_REQUEST_BYTES) {
				await reader.cancel();
				return new Response(null, { status: 413 });
			}
			body += decoder.decode(value, { stream: true });
		}
		data = JSON.parse(body + decoder.decode());
	} catch {
		return new Response(null, { status: 400 });
	} finally {
		reader.releaseLock();
	}

	const result = chatCommand.safeParse(data);
	if (!result.success) return new Response(null, { status: 400 });
	try {
		const country =
			result.data.type === "join" ? requestCountry(request.headers) : undefined;
		const status = await handleCommand(result.data, country);
		return new Response(null, { status: Number(status) });
	} catch {
		return new Response(null, { status: 503 });
	}
}
