"use client";

import {
	type ChatMode,
	type GuestSelection,
	MAX_NAME_LENGTH,
	chatModeLabels,
} from "@/lib/chat-protocol";
import { ArrowRight, MessageSquare, Mic, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

export const GUEST_SELECTION_KEY = "nocap.guest.selection";
const modes = { text: MessageSquare, voice: Mic, video: Video } as const;

export function GuestJoinCard({
	onJoin,
}: { onJoin?: (selection: GuestSelection) => void }) {
	const router = useRouter();
	const [mode, setMode] = useState<ChatMode>("video");
	const [name, setName] = useState("");

	function join(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const selection = {
			mode,
			name: mode === "voice" ? "" : name.trim(),
		};
		if (onJoin) {
			onJoin(selection);
			return;
		}

		try {
			sessionStorage.setItem(GUEST_SELECTION_KEY, JSON.stringify(selection));
		} catch {
			// The chat route also accepts a name directly.
		}
		router.push("/chat");
	}

	return (
		<form
			className="w-full max-w-md border border-white/15 bg-[#141210] p-6 text-white shadow-[8px_8px_0_rgba(255,91,43,0.2)] sm:p-9"
			onSubmit={join}
		>
			<h2 className="text-3xl font-black tracking-tight">Join the chat</h2>
			<fieldset className="mt-6">
				<legend className="mb-2 text-sm font-semibold">
					Choose how to chat
				</legend>
				<div className="grid grid-cols-3 gap-2">
					{(Object.keys(modes) as ChatMode[]).map((choice) => {
						const Icon = modes[choice];
						return (
							<label key={choice} className="cursor-pointer">
								<input
									type="radio"
									name="mode"
									value={choice}
									checked={mode === choice}
									onChange={() => setMode(choice)}
									className="peer sr-only"
								/>
								<span className="flex min-h-14 flex-col items-center justify-center gap-1 border border-white/20 bg-black/30 text-sm text-white/65 peer-checked:border-primary peer-checked:bg-primary/15 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
									<Icon aria-hidden size={16} /> {chatModeLabels[choice]}
								</span>
							</label>
						);
					})}
				</div>
			</fieldset>
			{mode === "voice" ? (
				<p className="mt-4 text-sm text-white/65">
					Voice uses a random alias and keeps your camera off.
				</p>
			) : (
				<>
					<label
						className="mt-7 block text-sm font-semibold"
						htmlFor="display-name"
					>
						Display name{" "}
						<span className="font-normal text-white/50">(optional)</span>
					</label>
					<input
						autoComplete="off"
						className="mt-2 h-12 w-full border border-white/20 bg-black/30 px-3 text-base outline-none placeholder:text-white/40 focus:border-primary"
						id="display-name"
						maxLength={MAX_NAME_LENGTH}
						name="name"
						value={name}
						onChange={(event) => setName(event.target.value)}
						placeholder="Your nickname"
						aria-describedby="guest-name-help"
					/>
					<p className="mt-2 text-sm text-white/60" id="guest-name-help">
						Leave it blank and we’ll pick a name for you.
					</p>
				</>
			)}
			<button
				className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 bg-primary px-4 font-bold text-primary-foreground transition-colors hover:bg-primary/85"
				type="submit"
			>
				Start chatting <ArrowRight aria-hidden size={17} />
			</button>
			<p className="mt-4 text-xs leading-5 text-white/55">
				For ages 18 and up. By joining, you agree to the{" "}
				<a className="underline hover:text-white" href="/terms">
					Terms of Service
				</a>
				.
			</p>
		</form>
	);
}
