import { runChatState } from "../redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let cached: { online: number; expiresAt: number } | undefined;
let refreshing: Promise<number> | undefined;

async function onlineCount() {
	if (cached && Date.now() < cached.expiresAt) return cached.online;

	refreshing ??= runChatState("count")
		.then((result) => {
			const online = Number(result);
			cached = { online, expiresAt: Date.now() + 5_000 };
			return online;
		})
		.finally(() => {
			refreshing = undefined;
		});

	return refreshing;
}

export async function GET() {
	try {
		return Response.json(
			{ online: await onlineCount() },
			{ headers: { "Cache-Control": "public, max-age=0, s-maxage=5" } },
		);
	} catch {
		return new Response(null, { status: 503 });
	}
}
