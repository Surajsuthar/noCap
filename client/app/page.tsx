import { GuestCount } from "@/components/guest-count";
import { GuestJoinCard } from "@/components/guest-join-card";
import { Video } from "lucide-react";
import Link from "next/link";

export default function Home() {
	return (
		<main className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-[#0d0d0c] px-5 text-white sm:px-10">
			<div
				aria-hidden
				className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_84%_34%,#381a10,transparent_50%),radial-gradient(ellipse_at_6%_98%,#193029,transparent_45%)]"
			/>
			<div
				aria-hidden
				className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(90deg,#ffffff09_1px,transparent_1px),linear-gradient(#ffffff09_1px,transparent_1px)] bg-size-[48px_48px]"
			/>

			<header className="mx-auto flex w-full max-w-7xl items-center justify-between border-b border-white/10 py-5">
				<Link
					href="/"
					className="flex items-center gap-3 font-mono text-2xl font-black"
					aria-label="NoCap home"
				>
					<span className="grid size-10 place-items-center bg-primary text-primary-foreground">
						<Video aria-hidden className="size-5" />
					</span>
					<span>
						NO<span className="text-white/55">CAP</span>
					</span>
				</Link>
				<Link
					href="/about-us"
					className="text-sm text-white/65 hover:text-white"
				>
					About NoCap
				</Link>
			</header>

			<section className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-10 py-14 md:grid-cols-2 md:gap-12 lg:py-24">
				<div>
					<h1 className="max-w-2xl text-5xl leading-[0.95] font-black sm:text-6xl lg:text-8xl">
						Meet someone new.
					</h1>
					<p className="mt-6 max-w-md text-base leading-relaxed text-white/65 sm:text-lg">
						Meet a random guest for a text chat, voice call, or video call. Hit
						Skip anytime to meet the next person.
					</p>
					<div className="mt-5 min-h-5">
						<GuestCount />
					</div>
				</div>
				<div className="md:justify-self-end md:w-full lg:max-w-md">
					<GuestJoinCard />
				</div>
			</section>

			<footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 border-t border-white/10 py-5 text-sm text-white/55">
				<span>NoCap</span>
				<nav aria-label="Legal" className="flex gap-5">
					<Link className="hover:text-white" href="/terms">
						Terms
					</Link>
					<Link className="hover:text-white" href="/privacy-policy">
						Privacy
					</Link>
				</nav>
			</footer>
		</main>
	);
}
