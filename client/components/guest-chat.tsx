"use client";

import { ChatHeader } from "@/components/chat-header";
import { ChatRoom } from "@/components/chat-room";
import {
	GUEST_SELECTION_KEY,
	GuestJoinCard,
} from "@/components/guest-join-card";
import { type GuestSelection, guestSelection } from "@/lib/chat-protocol";
import { useEffect, useState } from "react";

export function GuestChat() {
	const [selection, setSelection] = useState<GuestSelection | null>(null);

	useEffect(() => {
		try {
			const stored = sessionStorage.getItem(GUEST_SELECTION_KEY);
			sessionStorage.removeItem(GUEST_SELECTION_KEY);
			if (stored !== null) {
				const result = guestSelection.safeParse(JSON.parse(stored));
				if (result.success) setSelection(result.data);
			}
		} catch {
			// The guest form remains available without browser storage.
		}
	}, []);

	if (selection !== null) {
		return (
			<ChatRoom
				requestedName={selection.name}
				mode={selection.mode}
				onLeave={() => setSelection(null)}
			/>
		);
	}

	return (
		<main className="flex min-h-dvh flex-col bg-[#0d0d0c] text-white">
			<ChatHeader name="" />
			<div className="grid flex-1 place-items-center px-5 py-10">
				<GuestJoinCard onJoin={setSelection} />
			</div>
		</main>
	);
}
