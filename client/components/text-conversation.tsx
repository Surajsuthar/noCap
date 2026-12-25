"use client";

import { type ChatMessage, MAX_MESSAGE_LENGTH } from "@/lib/chat-protocol";
import { MessageSquare, Send } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { CountryLabel } from "./country-label";

export function TextConversation({
	peerName,
	peerCountry,
	messages,
	onSend,
}: {
	peerName: string;
	peerCountry?: string;
	messages: ChatMessage[];
	onSend: (text: string) => Promise<void>;
}) {
	const [draft, setDraft] = useState("");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState("");
	const transcript = useRef<HTMLDivElement>(null);
	const keepAtBottom = useRef(true);

	useEffect(() => {
		const log = transcript.current;
		if (messages.length && log && keepAtBottom.current) {
			log.scrollTop = log.scrollHeight;
		}
	}, [messages]);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const text = draft.trim();
		if (!text || sending) return;
		setSending(true);
		setError("");
		try {
			await onSend(text);
			setDraft((current) => (current.trim() === text ? "" : current));
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Couldn’t send the message.",
			);
		} finally {
			setSending(false);
		}
	}

	return (
		<section
			className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-4 sm:px-8"
			aria-label="Text conversation"
		>
			<div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/10 py-4">
				<h1 className="min-w-0 break-words text-lg font-bold">{peerName}</h1>
				<CountryLabel code={peerCountry} />
			</div>
			<div
				ref={transcript}
				role="log"
				aria-label="Messages"
				className="flex flex-1 flex-col gap-4 overflow-y-auto py-4"
				onScroll={(event) => {
					const log = event.currentTarget;
					keepAtBottom.current =
						log.scrollHeight - log.scrollTop - log.clientHeight < 60;
				}}
			>
				{messages.length === 0 && (
					<p className="m-auto flex items-center gap-2 text-sm text-white/65">
						<MessageSquare aria-hidden size={16} /> Say hello to start the
						conversation.
					</p>
				)}
				{messages.map((message) => (
					<div
						key={message.id}
						className={`max-w-[85%] break-words border px-3 py-2 text-sm sm:max-w-[72%] ${message.own ? "self-end border-primary/35 bg-primary/15" : "self-start border-white/15 bg-white/5"}`}
					>
						<span className="sr-only">{message.own ? "You" : peerName} </span>
						<p className="whitespace-pre-wrap">{message.text}</p>
					</div>
				))}
			</div>
			<form
				onSubmit={submit}
				className="shrink-0 border-t border-white/10 py-4"
			>
				{error && (
					<p role="alert" className="mb-2 text-sm text-red-300">
						{error}
					</p>
				)}
				<label htmlFor="message" className="sr-only">
					Message
				</label>
				<div className="flex gap-2">
					<input
						autoComplete="off"
						id="message"
						maxLength={MAX_MESSAGE_LENGTH}
						placeholder="Write a message…"
						value={draft}
						onChange={(event) => setDraft(event.target.value)}
						className="min-w-0 flex-1 border border-white/20 bg-white/5 px-3 outline-none focus:border-primary"
					/>
					<button
						type="submit"
						disabled={!draft.trim() || sending}
						className="flex min-h-11 items-center gap-2 bg-primary px-4 font-bold text-primary-foreground disabled:opacity-40"
					>
						<Send aria-hidden size={16} /> Send
					</button>
				</div>
			</form>
		</section>
	);
}
