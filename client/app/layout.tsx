import type { Metadata } from "next";
import { Oxanium, Source_Code_Pro } from "next/font/google";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { TooltipProvider } from "@/components/ui/tooltip";

const fontSans = Oxanium({
	subsets: ["latin"],
	variable: "--font-sans",
});

const fontMono = Source_Code_Pro({
	subsets: ["latin"],
	variable: "--font-mono",
});

export const metadata: Metadata = {
	title: {
		default: "NoCap — Random Chat, Voice, and Video",
		template: "%s — NoCap",
	},
	description:
		"Meet someone new through random one-to-one text chat, anonymous voice calls, or video calls.",
	keywords: [
		"nocap",
		"random video call",
		"omegle alternative",
		"video chat with strangers",
		"live video chat",
		"meet strangers online",
		"anonymous video call",
		"random chat",
	],
	openGraph: {
		title: "NoCap — Random Chat, Voice, and Video",
		description:
			"Meet someone new through random one-to-one text chat, anonymous voice calls, or video calls.",
		type: "website",
		siteName: "NoCap",
	},
	twitter: {
		card: "summary_large_image",
		title: "NoCap — Random Chat, Voice, and Video",
		description:
			"Meet someone new through random one-to-one text chat, anonymous voice calls, or video calls.",
	},
	robots: {
		index: true,
		follow: true,
	},
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html
			lang="en"
			suppressHydrationWarning
			className={`${fontSans.variable} ${fontMono.variable} antialiased`}
		>
			<body className="min-h-full flex flex-col">
				<TooltipProvider>
					<ThemeProvider>
						<Analytics />
						{children}
					</ThemeProvider>
				</TooltipProvider>
			</body>
		</html>
	);
}
