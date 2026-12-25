import { type ChatMode, chatModeLabels } from "@/lib/chat-protocol";
import Link from "next/link";
import { CountryLabel } from "./country-label";

export function ChatHeader({
	name,
	mode,
	country,
}: { name: string; mode?: ChatMode; country?: string }) {
	return (
		<header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-black/30 px-4 py-3">
			<Link href="/" className="flex items-center gap-3 font-semibold">
				<span className="grid size-8 place-items-center bg-primary text-xs text-primary-foreground">
					NC
				</span>
				NoCap
			</Link>
			{mode && (
				<span className="text-sm font-semibold text-white/65">
					{chatModeLabels[mode]} chat
				</span>
			)}
			{name && (
				<div className="min-w-0 text-right">
					<p className="truncate text-sm text-white/65">
						Chatting as <span className="text-white">{name}</span>
					</p>
					<CountryLabel code={country} />
				</div>
			)}
		</header>
	);
}
