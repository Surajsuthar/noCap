"use client";

import { useEffect, useState } from "react";

export function GuestCount() {
	const [online, setOnline] = useState<number | null>(null);

	useEffect(() => {
		const active = new AbortController();
		let timer: ReturnType<typeof setTimeout> | undefined;
		async function refresh() {
			if (!document.hidden) {
				try {
					const response = await fetch("/api/chat/presence", {
						signal: AbortSignal.any([
							active.signal,
							AbortSignal.timeout(5_000),
						]),
					});
					if (!response.ok) throw new Error("Presence is unavailable.");
					if (!active.signal.aborted) setOnline((await response.json()).online);
				} catch {
					if (!active.signal.aborted) setOnline(null);
				}
			}
			if (!active.signal.aborted) {
				timer = setTimeout(refresh, 10_000 + Math.random() * 4_000);
			}
		}

		void refresh();
		return () => {
			active.abort();
			clearTimeout(timer);
		};
	}, []);

	if (online === null) return null;

	return (
		<p className="flex items-center gap-2 text-sm text-white/65">
			<span aria-hidden className="size-2 rounded-full bg-emerald-400" />
			{online.toLocaleString()} {online === 1 ? "guest" : "guests"} online
		</p>
	);
}
