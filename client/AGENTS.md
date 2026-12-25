# NoCap Client and Server

- Next.js 16 App Router, React, TypeScript, Tailwind, and Biome.
- Read the relevant local Next.js docs in `node_modules/next/dist/docs/` before editing framework code.
- `app/page.tsx` shows the guest join card. `app/chat/page.tsx` renders the guest lobby or active room.
- `components/chat-room.tsx` handles local devices and call controls. `hooks/use-guest-call.ts` handles WebRTC and signaling.
- `app/api/chat/route.ts` streams matchmaking and signaling events. Redis holds shared guest sessions and presence. Each Node process handles its own open streams.
- Reuse the theme tokens and components under `components/ui/` where appropriate.
- Run `bun run dev`, `bun run build`, and `bun run typecheck` from the repo root.
