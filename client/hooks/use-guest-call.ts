"use client";

import {
	CHAT_ENDPOINT,
	type ChatCommand,
	type ChatEvent,
	type ChatMessage,
	type ChatMode,
	type Signal,
} from "@/lib/chat-protocol";
import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

export type CallStatus =
	| "connecting"
	| "waiting"
	| "waiting-next"
	| "matched"
	| "connected"
	| "call-error"
	| "offline";

type Room = {
	id: string;
	connection: RTCPeerConnection;
	pendingCandidates: RTCIceCandidateInit[];
	timeout: ReturnType<typeof setTimeout>;
};

type SessionCommand = ChatCommand extends infer Command
	? Command extends ChatCommand
		? Omit<Command, "sessionId">
		: never
	: never;

async function sendCommand(command: ChatCommand, keepalive = false) {
	const response = await fetch(CHAT_ENDPOINT, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(command),
		keepalive,
		signal: AbortSignal.timeout(8_000),
	});
	if (response.status === 429)
		throw new Error("Please wait before sending again.");
	if (!response.ok)
		throw new Error("Couldn’t send. Check that you’re still connected.");
}

const stun: RTCIceServer = { urls: "stun:stun.l.google.com:19302" };

function iceServers(): RTCIceServer[] {
	const url = process.env.NEXT_PUBLIC_TURN_URL;
	const username = process.env.NEXT_PUBLIC_TURN_USERNAME;
	const credential = process.env.NEXT_PUBLIC_TURN_CREDENTIAL;
	return url && username && credential
		? [stun, { urls: url, username, credential }]
		: [stun];
}

async function syncTracks(
	connection: RTCPeerConnection,
	stream: MediaStream | null,
) {
	await Promise.all(
		connection.getTransceivers().map(async (transceiver) => {
			const kind = transceiver.receiver.track.kind;
			const track = stream
				?.getTracks()
				.find((candidate) => candidate.kind === kind);
			await transceiver.sender.replaceTrack(track ?? null);
		}),
	);
}

export function useGuestCall(
	requestedName: string,
	mode: ChatMode,
	streamRef: RefObject<MediaStream | null>,
	remoteMediaRef: RefObject<HTMLMediaElement | null>,
) {
	const [status, setStatus] = useState<CallStatus>("connecting");
	const [country, setCountry] = useState<string>();
	const [name, setName] = useState("");
	const [peer, setPeer] = useState<{ name: string; country?: string } | null>(
		null,
	);
	const [roomId, setRoomId] = useState<string>();
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [attempt, setAttempt] = useState(0);
	const reconnects = useRef(0);
	const roomRef = useRef<Room | null>(null);
	const skipRef = useRef<() => void>(() => {});
	const messageRef = useRef<((text: string) => Promise<void>) | undefined>(
		undefined,
	);

	const updateTracks = useCallback(async (stream: MediaStream | null) => {
		const room = roomRef.current;
		if (!room) return;
		try {
			await syncTracks(room.connection, stream);
		} catch {
			if (roomRef.current === room) setStatus("call-error");
		}
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: Rejoin opens a new guest session.
	useEffect(() => {
		const events = new EventSource(CHAT_ENDPOINT);
		let sessionId: string | undefined;
		let currentRoomId: string | undefined;
		let ended = false;
		let processing = Promise.resolve();
		let retryTimer: ReturnType<typeof setTimeout> | undefined;

		function closeRoom() {
			const room = roomRef.current;
			currentRoomId = undefined;
			roomRef.current = null;
			if (room) {
				clearTimeout(room.timeout);
				room.connection.close();
			}
			if (remoteMediaRef.current) remoteMediaRef.current.srcObject = null;
			setPeer(null);
			setRoomId(undefined);
			setMessages([]);
		}

		function stop() {
			if (ended) return;
			ended = true;
			events.close();
			closeRoom();
			window.removeEventListener("pagehide", offline);
			if (sessionId) {
				void sendCommand({ type: "leave", sessionId }, true).catch(() => {});
			}
		}

		function offline() {
			if (ended) return;
			stop();
			setStatus("offline");
		}

		function reconnect() {
			if (ended) return;
			if (reconnects.current >= 4) {
				offline();
				return;
			}
			const delay = 500 * 2 ** reconnects.current++ + Math.random() * 350;
			stop();
			setStatus("connecting");
			retryTimer = setTimeout(() => setAttempt((value) => value + 1), delay);
		}

		function send(command: SessionCommand) {
			if (!sessionId || ended) return;
			void sendCommand({ ...command, sessionId }).catch(reconnect);
		}

		function signal(room: Room, payload: Signal) {
			if (roomRef.current === room) {
				send({ type: "signal", roomId: room.id, payload });
			}
		}

		if (mode === "text") {
			messageRef.current = async (text) => {
				if (!sessionId || !currentRoomId || ended) {
					throw new Error("Wait for a guest to join before sending.");
				}
				await sendCommand({
					type: "message",
					sessionId,
					roomId: currentRoomId,
					text,
				});
			};
		}

		skipRef.current = () => {
			const roomId = currentRoomId;
			if (!roomId) return;
			closeRoom();
			setStatus("waiting-next");
			send({ type: "skip", roomId });
		};

		async function handle(event: ChatEvent) {
			if (ended) return;
			if (event.type === "ready") {
				sessionId = event.sessionId;
				send({ type: "join", name: requestedName, mode });
				return;
			}
			if (event.type === "waiting") {
				reconnects.current = 0;
				closeRoom();
				setName(event.name);
				setCountry(event.country);
				setStatus(event.hasPreviousMatch ? "waiting-next" : "waiting");
				return;
			}
			if (event.type === "matched") {
				reconnects.current = 0;
				closeRoom();
				currentRoomId = event.roomId;
				setRoomId(event.roomId);
				setName(event.name);
				setCountry(event.country);
				setPeer({ name: event.peerName, country: event.peerCountry });
				if (mode === "text") {
					setStatus("connected");
					return;
				}
				setStatus("matched");
				const connection = new RTCPeerConnection({ iceServers: iceServers() });
				const inbound = new MediaStream();
				const room: Room = {
					id: event.roomId,
					connection,
					pendingCandidates: [],
					timeout: setTimeout(() => {
						if (
							roomRef.current === room &&
							connection.connectionState !== "connected"
						) {
							setStatus("call-error");
						}
					}, 25_000),
				};
				roomRef.current = room;
				connection.ontrack = ({ track }) => {
					if (roomRef.current !== room) return;
					inbound.addTrack(track);
					if (
						remoteMediaRef.current?.srcObject !== inbound &&
						remoteMediaRef.current
					) {
						remoteMediaRef.current.srcObject = inbound;
					}
				};
				connection.onconnectionstatechange = () => {
					if (roomRef.current !== room) return;
					if (connection.connectionState === "connected") {
						clearTimeout(room.timeout);
						setStatus("connected");
					} else if (connection.connectionState === "failed") {
						setStatus("call-error");
					}
				};
				connection.onicecandidate = ({ candidate }) => {
					if (!candidate?.candidate) return;
					const {
						candidate: value,
						sdpMid,
						sdpMLineIndex,
						usernameFragment,
					} = candidate;
					signal(room, {
						kind: "candidate",
						candidate: {
							candidate: value,
							sdpMid,
							sdpMLineIndex,
							usernameFragment,
						},
					});
				};

				if (event.initiator) {
					connection.addTransceiver("audio", { direction: "sendrecv" });
					if (mode === "video") {
						connection.addTransceiver("video", { direction: "sendrecv" });
					}
					await syncTracks(connection, streamRef.current);
					await connection.setLocalDescription();
					const sdp = connection.localDescription?.sdp;
					if (sdp)
						signal(room, {
							kind: "offer",
							description: { type: "offer", sdp },
						});
				}
				return;
			}

			if (event.type === "message") {
				if (mode === "text" && event.roomId === currentRoomId) {
					setMessages((previous) => [...previous.slice(-149), event]);
				}
				return;
			}

			const room = roomRef.current;
			if (!room || event.roomId !== room.id) return;
			const { connection } = room;
			const { payload } = event;
			if (payload.kind === "candidate") {
				if (connection.remoteDescription) {
					await connection.addIceCandidate(payload.candidate);
				} else if (room.pendingCandidates.length < 128) {
					room.pendingCandidates.push(payload.candidate);
				}
				return;
			}

			await connection.setRemoteDescription(payload.description);
			for (const candidate of room.pendingCandidates.splice(0)) {
				await connection.addIceCandidate(candidate);
			}
			if (payload.kind === "offer") {
				for (const transceiver of connection.getTransceivers()) {
					transceiver.direction = "sendrecv";
				}
				await syncTracks(connection, streamRef.current);
				await connection.setLocalDescription();
				const sdp = connection.localDescription?.sdp;
				if (sdp)
					signal(room, {
						kind: "answer",
						description: { type: "answer", sdp },
					});
			}
		}

		events.onmessage = ({ data }) => {
			processing = processing
				.then(async () => {
					const event = JSON.parse(data) as ChatEvent;
					try {
						await handle(event);
					} catch {
						if (!ended && "roomId" in event && currentRoomId === event.roomId) {
							setStatus("call-error");
						}
					}
				})
				.catch(reconnect);
		};
		events.onerror = reconnect;
		window.addEventListener("pagehide", offline);

		return () => {
			clearTimeout(retryTimer);
			stop();
		};
	}, [attempt, mode, requestedName, remoteMediaRef, streamRef]);

	return {
		status,
		name,
		country,
		peer,
		roomId,
		messages,
		sendMessage: async (text: string) => {
			await messageRef.current?.(text);
		},
		updateTracks,
		skip: () => skipRef.current(),
		retry: () => {
			reconnects.current = 0;
			setStatus("connecting");
			setAttempt((value) => value + 1);
		},
	};
}
