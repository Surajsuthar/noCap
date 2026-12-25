import { z } from "zod";

export const CHAT_ENDPOINT = "/api/chat";
export const MAX_NAME_LENGTH = 32;
export const MAX_MESSAGE_LENGTH = 1_000;
export const MAX_CHAT_REQUEST_BYTES = 32 * 1024;

export const chatMode = z.enum(["text", "voice", "video"]);
export type ChatMode = z.infer<typeof chatMode>;
export const chatModeLabels: Record<ChatMode, string> = {
	text: "Text",
	voice: "Voice",
	video: "Video",
};

export const guestSelection = z.object({
	name: z.string().trim().max(MAX_NAME_LENGTH),
	mode: chatMode.default("video"),
});
export type GuestSelection = z.infer<typeof guestSelection>;

const description = <T extends "offer" | "answer">(type: T) =>
	z.object({ type: z.literal(type), sdp: z.string().min(1).max(16_384) });

const signal = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("offer"), description: description("offer") }),
	z.object({ kind: z.literal("answer"), description: description("answer") }),
	z.object({
		kind: z.literal("candidate"),
		candidate: z.object({
			candidate: z.string().min(1).max(2_048),
			sdpMid: z.string().max(32).nullish(),
			sdpMLineIndex: z.number().int().min(0).max(65_535).nullish(),
			usernameFragment: z.string().max(256).nullish(),
		}),
	}),
]);

export const chatCommand = z.discriminatedUnion("type", [
	guestSelection.extend({
		type: z.literal("join"),
		sessionId: z.string().uuid(),
	}),
	z.object({
		type: z.literal("skip"),
		sessionId: z.string().uuid(),
		roomId: z.string().uuid(),
	}),
	z.object({ type: z.literal("leave"), sessionId: z.string().uuid() }),
	z.object({
		type: z.literal("signal"),
		sessionId: z.string().uuid(),
		roomId: z.string().uuid(),
		payload: signal,
	}),
	z.object({
		type: z.literal("message"),
		sessionId: z.string().uuid(),
		roomId: z.string().uuid(),
		text: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
	}),
]);

export type ChatCommand = z.infer<typeof chatCommand>;
export type Signal = z.infer<typeof signal>;
export type ChatEvent =
	| { type: "ready"; sessionId: string }
	| {
			type: "waiting";
			country?: string;
			name: string;
			hasPreviousMatch: boolean;
	  }
	| {
			type: "matched";
			roomId: string;
			name: string;
			country?: string;
			peerName: string;
			peerCountry?: string;
			initiator: boolean;
	  }
	| { type: "signal"; roomId: string; payload: Signal }
	| { type: "message"; roomId: string; id: string; text: string; own: boolean };

export type ChatMessage = Extract<ChatEvent, { type: "message" }>;
