# NoCap

NoCap pairs guests at random within three modes. Text needs no camera or microphone. Voice uses only the microphone and assigns guests random aliases. Video supports both camera and microphone. The homepage count includes waiting and matched guests across all three modes.

## Run locally

Start a local Redis 7 or newer server, then run these commands from the repo root:

```sh
bun install
bun run dev
```

The app defaults to `redis://127.0.0.1:6379`. Set `REDIS_URL` in `client/.env.local` to use a different Redis primary.

Open [localhost:3000](http://localhost:3000) in two windows and click **Start chatting** in both. If either guest presses **Skip** with just two guests online, both wait for a different guest. Open a third window to test the next match.

## Hosting

Run Next.js in Node behind a load balancer and point every replica at the same Redis primary using `REDIS_URL`. Use the same `CHAT_REDIS_PREFIX` across replicas in one environment. Use different prefixes for environments that share Redis.

The load balancer can route each command to any instance. Each SSE request stays on its original connection while it is open. Use HTTPS with HTTP/2 at the edge, disable buffering for `/api/chat`, and give the proxy a read timeout longer than the 15-second stream heartbeat. Configure the instance and proxy connection limits with room for ordinary page and API traffic. `CHAT_MAX_STREAMS` defaults to 2,000 per Next.js process and limits open chat streams. That setting is a guardrail, and the deployment's measured capacity determines the actual limit.

Redis atomically tracks waiting guests, rooms, and presence. Each app instance reads one Redis stream and delivers events to its connected guests. A dead instance's guest leases expire in about 30 seconds, and surviving guests can requeue. Guests whose stream drops automatically try to rejoin. A rejoin starts a fresh session.

Use a Redis primary with failover and monitor Redis latency, connection counts, and match time as traffic grows. The current matcher uses one shared Redis primary for the pool. WebRTC carries audio and video between guests, with an optional TURN relay for networks that need it. Set `NEXT_PUBLIC_TURN_URL`, `NEXT_PUBLIC_TURN_USERNAME`, and `NEXT_PUBLIC_TURN_CREDENTIAL` before building to enable a relay. These values are visible to browsers, so use credentials scoped for client use.

## Verification

Run `bun run build` from the repo root, then `node --test client/tests/chat.integration.mjs`. The test starts an isolated Redis process and two Next.js instances. Set `CHAT_TEST_GUESTS` to an even number to change the concurrent guest count.
