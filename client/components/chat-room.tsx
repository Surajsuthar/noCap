"use client";

import { ChatHeader } from "@/components/chat-header";
import { CountryLabel } from "@/components/country-label";
import { TextConversation } from "@/components/text-conversation";
import { type CallStatus, useGuestCall } from "@/hooks/use-guest-call";
import type { ChatMode } from "@/lib/chat-protocol";
import {
	Mic,
	MicOff,
	PhoneOff,
	ScanFace,
	Shuffle,
	Video,
	VideoOff,
	Volume2,
	VolumeX,
} from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

const MEDIA_STORAGE_KEY = "nocap.chat.media.v1";

type MediaPreferences = {
	audioDeviceId: string;
	videoDeviceId: string;
	micOn: boolean;
	camOn: boolean;
	volOn: boolean;
};

type DeviceOption = { deviceId: string; label: string };

const defaultPreferences: MediaPreferences = {
	audioDeviceId: "",
	videoDeviceId: "",
	micOn: true,
	camOn: true,
	volOn: true,
};

const statusLabels: Record<CallStatus, string> = {
	connecting: "Joining chat…",
	waiting: "Looking for someone…",
	"waiting-next": "Waiting for a different guest…",
	matched: "Connecting your call…",
	connected: "Connected",
	"call-error": "Couldn’t connect this call.",
	offline: "Chat disconnected.",
};

export function ChatRoom({
	requestedName,
	mode,
	onLeave,
}: {
	requestedName: string;
	mode: ChatMode;
	onLeave: () => void;
}) {
	const localVideoRef = useRef<HTMLVideoElement>(null);
	const remoteMediaRef = useRef<HTMLMediaElement>(null);
	const attachRemoteMedia = useCallback((element: HTMLMediaElement | null) => {
		remoteMediaRef.current = element;
	}, []);
	const streamRef = useRef<MediaStream | null>(null);
	const [preferences, setPreferences] = useState<MediaPreferences | null>(null);
	const [mediaStatus, setMediaStatus] = useState<"idle" | "ready" | "blocked">(
		"idle",
	);
	const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
	const attachLocalVideo = useCallback((video: HTMLVideoElement | null) => {
		localVideoRef.current = video;
		if (video) video.srcObject = streamRef.current;
	}, []);
	const {
		status,
		name,
		peer,
		roomId,
		messages,
		sendMessage,
		updateTracks,
		skip,
		retry,
		country,
	} = useGuestCall(requestedName, mode, streamRef, remoteMediaRef);

	const refreshDevices = useCallback(async () => {
		if (!navigator.mediaDevices?.enumerateDevices) return;
		try {
			setDevices(await navigator.mediaDevices.enumerateDevices());
		} catch {
			setDevices([]);
		}
	}, []);

	useEffect(() => {
		if (mode === "text") return;
		setPreferences(readStoredPreferences());
		const media = navigator.mediaDevices;
		media?.addEventListener("devicechange", refreshDevices);
		return () => media?.removeEventListener("devicechange", refreshDevices);
	}, [mode, refreshDevices]);

	const hasPreferences = preferences !== null;
	const {
		camOn: preferredCamera,
		micOn,
		videoDeviceId,
		audioDeviceId,
	} = preferences ?? defaultPreferences;
	const camOn = mode === "video" && preferredCamera;
	useEffect(() => {
		if (mode === "text" || !hasPreferences) return;
		let canceled = false;
		let stream: MediaStream | null = null;

		async function start() {
			if (!camOn && !micOn) {
				setMediaStatus("ready");
				return;
			}
			setMediaStatus("idle");
			const media = navigator.mediaDevices;
			if (!media?.getUserMedia) {
				setMediaStatus("blocked");
				return;
			}
			const audio = micOn && deviceConstraint(audioDeviceId);
			const video = camOn && deviceConstraint(videoDeviceId);
			try {
				try {
					stream = await media.getUserMedia({ audio, video });
				} catch (error) {
					if (canceled || !audio || !video) throw error;
					const tracks = await Promise.allSettled([
						media.getUserMedia({ audio }),
						media.getUserMedia({ video }),
					]);
					stream = new MediaStream(
						tracks.flatMap((result) =>
							result.status === "fulfilled" ? result.value.getTracks() : [],
						),
					);
					if (stream.getTracks().length === 0) throw error;
				}
				if (canceled) {
					for (const track of stream.getTracks()) track.stop();
					return;
				}
				streamRef.current = stream;
				if (localVideoRef.current) localVideoRef.current.srcObject = stream;
				void updateTracks(stream);
				setMediaStatus(
					camOn && stream.getVideoTracks().length === 0 ? "blocked" : "ready",
				);
				void refreshDevices();
			} catch {
				if (!canceled) setMediaStatus("blocked");
			}
		}

		void start();
		return () => {
			canceled = true;
			for (const track of stream?.getTracks() ?? []) track.stop();
			streamRef.current = null;
			void updateTracks(null);
		};
	}, [
		audioDeviceId,
		camOn,
		hasPreferences,
		micOn,
		mode,
		refreshDevices,
		updateTracks,
		videoDeviceId,
	]);

	const currentPreferences = preferences ?? defaultPreferences;
	function updatePreferences(patch: Partial<MediaPreferences>) {
		const next = { ...currentPreferences, ...patch };
		setPreferences(next);
		try {
			localStorage.setItem(MEDIA_STORAGE_KEY, JSON.stringify(next));
		} catch {
			// Device toggles also work when browser storage is unavailable.
		}
	}

	function deviceOptions(kind: "audioinput" | "videoinput", label: string) {
		return devices
			.filter((device) => device.kind === kind && device.deviceId)
			.map((device, index) => ({
				deviceId: device.deviceId,
				label: device.label || `${label} ${index + 1}`,
			}));
	}

	return (
		<main className="flex h-dvh flex-col overflow-hidden bg-[#0d0d0c] text-white">
			<ChatHeader name={name} mode={mode} country={country} />
			{mode === "text" &&
				(roomId && peer ? (
					<TextConversation
						key={roomId}
						peerName={peer.name}
						peerCountry={peer.country}
						messages={messages}
						onSend={sendMessage}
					/>
				) : (
					<div className="grid flex-1 place-items-center px-4">
						<p className="text-sm text-white/65">{statusLabels[status]}</p>
					</div>
				))}
			{mode === "voice" && (
				<section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 overflow-y-auto p-4">
					<div className="grid size-20 shrink-0 place-items-center rounded-full border border-primary/35 bg-primary/10 text-primary">
						<Mic aria-hidden size={32} />
					</div>
					<div className="min-w-0 max-w-full text-center">
						<h1 className="break-words text-2xl font-bold">
							{peer?.name ?? statusLabels[status]}
						</h1>
						<CountryLabel code={peer?.country} />
					</div>
					<audio
						ref={attachRemoteMedia}
						autoPlay
						controls
						hidden={!peer}
						muted={!currentPreferences.volOn}
						aria-label="Guest audio"
					/>
					<div className="w-full max-w-xs">
						<DeviceSelect
							icon={<Mic size={12} />}
							label="Mic"
							options={deviceOptions("audioinput", "Microphone")}
							value={audioDeviceId}
							onChange={(value) => updatePreferences({ audioDeviceId: value })}
						/>
					</div>
					{mediaStatus === "blocked" && (
						<p className="text-sm text-white/65">
							Allow microphone access to speak.
						</p>
					)}
					<CallControls
						micOn={micOn}
						volOn={currentPreferences.volOn}
						onToggleMic={() => updatePreferences({ micOn: !micOn })}
						onToggleVolume={() =>
							updatePreferences({ volOn: !currentPreferences.volOn })
						}
						onEndCall={onLeave}
					/>
				</section>
			)}
			{mode === "video" && (
				<div className="flex min-h-0 flex-1 flex-col md:flex-row">
					<div className="relative min-h-0 min-w-0 flex-[1.3] overflow-hidden border-b border-white/10 bg-[radial-gradient(ellipse_at_top_left,#361c14,transparent_65%)] md:border-r md:border-b-0">
						<video
							ref={attachRemoteMedia}
							autoPlay
							className="absolute inset-0 h-full w-full object-contain"
							muted={!currentPreferences.volOn}
							playsInline
							aria-label="Guest video"
						/>
						{status !== "connected" && (
							<div className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center gap-3">
								<ScanFace aria-hidden className="size-10 text-white/40" />
								<p className="text-sm text-white/65">{statusLabels[status]}</p>
							</div>
						)}
						{peer && (
							<div className="absolute top-3 left-3 max-w-[80%] border border-white/10 bg-black/75 px-3 py-1 text-sm">
								<p className="truncate font-semibold">{peer.name}</p>
								<CountryLabel code={peer.country} />
							</div>
						)}
					</div>
					<LocalFeed
						audioInputs={deviceOptions("audioinput", "Microphone")}
						mediaStatus={mediaStatus}
						onChangePreferences={updatePreferences}
						onEndCall={onLeave}
						preferences={currentPreferences}
						videoInputs={deviceOptions("videoinput", "Camera")}
						videoRef={attachLocalVideo}
					/>
				</div>
			)}
			<footer className="flex shrink-0 items-center justify-between gap-4 border-t border-white/10 bg-black/30 px-4 py-3">
				<p aria-live="polite" className="text-sm text-white/65">
					{statusLabels[status]}
				</p>
				<div className="flex items-center gap-3">
					{mode === "text" && (
						<button
							className="border border-white/20 px-4 py-2 text-sm"
							onClick={onLeave}
							type="button"
						>
							Leave
						</button>
					)}
					{status === "offline" ? (
						<button
							className="bg-primary px-4 py-2 font-bold text-primary-foreground"
							onClick={retry}
							type="button"
						>
							Rejoin
						</button>
					) : (
						<button
							className="flex items-center gap-2 bg-primary px-4 py-2 font-bold text-primary-foreground disabled:opacity-40"
							disabled={
								status === "connecting" ||
								status === "waiting" ||
								status === "waiting-next"
							}
							onClick={skip}
							type="button"
						>
							<Shuffle aria-hidden size={15} /> Skip
						</button>
					)}
				</div>
			</footer>
		</main>
	);
}

function deviceConstraint(deviceId: string): boolean | MediaTrackConstraints {
	return deviceId ? { deviceId: { ideal: deviceId } } : true;
}

function LocalFeed({
	audioInputs,
	mediaStatus,
	onChangePreferences,
	onEndCall,
	preferences,
	videoInputs,
	videoRef,
}: {
	audioInputs: DeviceOption[];
	mediaStatus: "idle" | "ready" | "blocked";
	onChangePreferences: (patch: Partial<MediaPreferences>) => void;
	onEndCall: () => void;
	preferences: MediaPreferences;
	videoInputs: DeviceOption[];
	videoRef: (video: HTMLVideoElement | null) => void;
}) {
	return (
		<div className="relative flex min-h-0 min-w-0 flex-1 md:max-w-[350px] flex-col overflow-hidden bg-[#0f0f0e]">
			<div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(255,255,255,0.06),transparent_60%)]" />

			<div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-3">
				{preferences.camOn && mediaStatus === "ready" ? (
					<video
						ref={videoRef}
						autoPlay
						className="absolute inset-0 h-full w-full object-cover"
						muted
						playsInline
					/>
				) : (
					<LocalFeedPlaceholder
						camOn={preferences.camOn}
						status={mediaStatus}
					/>
				)}

				<div className="absolute top-3 left-3 border border-white/10 bg-black/40 px-2.5 py-1 backdrop-blur-sm">
					<p className="font-mono text-[10px] uppercase text-white/50">You</p>
				</div>

				{preferences.camOn && mediaStatus === "ready" && (
					<div className="absolute top-3 right-3 flex items-center gap-1.5 border border-primary/30 bg-black/50 px-2 py-1 backdrop-blur-sm">
						<span className="size-1.5 animate-pulse bg-primary" />
						<span className="font-mono text-[9px] uppercase text-primary/80">
							Live
						</span>
					</div>
				)}

				<DevicePanel
					audioDeviceId={preferences.audioDeviceId}
					audioInputs={audioInputs}
					onAudioChange={(audioDeviceId) =>
						onChangePreferences({ audioDeviceId })
					}
					onVideoChange={(videoDeviceId) =>
						onChangePreferences({ videoDeviceId })
					}
					videoDeviceId={preferences.videoDeviceId}
					videoInputs={videoInputs}
				/>
			</div>

			<CallControls
				camOn={preferences.camOn}
				micOn={preferences.micOn}
				onEndCall={onEndCall}
				onToggleCam={() => onChangePreferences({ camOn: !preferences.camOn })}
				onToggleMic={() => onChangePreferences({ micOn: !preferences.micOn })}
				onToggleVolume={() =>
					onChangePreferences({ volOn: !preferences.volOn })
				}
				volOn={preferences.volOn}
			/>
		</div>
	);
}

function LocalFeedPlaceholder({
	camOn,
	status,
}: {
	camOn: boolean;
	status: "idle" | "ready" | "blocked";
}) {
	const label = !camOn
		? "Camera off"
		: status === "blocked"
			? "Allow camera access"
			: "Starting camera…";

	return (
		<>
			{camOn ? (
				<Video className="text-white/20" size={32} />
			) : (
				<VideoOff className="text-white/15" size={32} />
			)}
			<p className="font-mono text-[10px] uppercase tracking-widest text-white/25">
				{label}
			</p>
		</>
	);
}

function DevicePanel({
	audioDeviceId,
	audioInputs,
	onAudioChange,
	onVideoChange,
	videoDeviceId,
	videoInputs,
}: {
	audioDeviceId: string;
	audioInputs: DeviceOption[];
	onAudioChange: (deviceId: string) => void;
	onVideoChange: (deviceId: string) => void;
	videoDeviceId: string;
	videoInputs: DeviceOption[];
}) {
	return (
		<div className="absolute right-2 bottom-2 left-2 grid gap-1 sm:right-3 sm:bottom-3 sm:left-3 sm:gap-2 border border-white/10 bg-black/50 p-2.5 backdrop-blur-sm">
			<DeviceSelect
				icon={<Mic size={12} />}
				label="Mic"
				onChange={onAudioChange}
				options={audioInputs}
				value={audioDeviceId}
			/>
			<DeviceSelect
				icon={<Video size={12} />}
				label="Cam"
				onChange={onVideoChange}
				options={videoInputs}
				value={videoDeviceId}
			/>
		</div>
	);
}

function DeviceSelect({
	icon,
	label,
	onChange,
	options,
	value,
}: {
	icon: ReactNode;
	label: string;
	onChange: (deviceId: string) => void;
	options: DeviceOption[];
	value: string;
}) {
	return (
		<label className="grid grid-cols-[42px_1fr] items-center gap-2">
			<span className="flex items-center gap-1.5 font-mono text-[9px] uppercase text-white/45">
				{icon}
				{label}
			</span>
			<select
				className="h-8 min-w-0 border border-white/10 bg-white/5 px-2 font-mono text-[10px] text-white/70 outline-none transition hover:border-white/20 focus:border-primary/60"
				onChange={(event) => onChange(event.target.value)}
				value={value}
			>
				<option value="">Default {label}</option>
				{options.map((option) => (
					<option key={option.deviceId} value={option.deviceId}>
						{option.label}
					</option>
				))}
			</select>
		</label>
	);
}

function CallControls({
	camOn = false,
	micOn,
	onEndCall,
	onToggleCam,
	onToggleMic,
	onToggleVolume,
	volOn,
}: {
	camOn?: boolean;
	micOn: boolean;
	onEndCall: () => void;
	onToggleCam?: () => void;
	onToggleMic: () => void;
	onToggleVolume: () => void;
	volOn: boolean;
}) {
	return (
		<div className="relative shrink-0 bg-linear-to-t from-black/90 via-black/60 to-transparent px-4 pt-3 pb-3 sm:pt-6 sm:pb-5">
			<div className="flex items-center justify-center gap-2">
				<ToggleButton
					iconOff={<MicOff size={16} />}
					iconOn={<Mic size={16} />}
					label="Mic"
					on={micOn}
					onClick={onToggleMic}
				/>
				{onToggleCam && (
					<ToggleButton
						iconOff={<VideoOff size={16} />}
						iconOn={<Video size={16} />}
						label="Camera"
						on={camOn}
						onClick={onToggleCam}
					/>
				)}
				<ToggleButton
					iconOff={<VolumeX size={16} />}
					iconOn={<Volume2 size={16} />}
					label="Volume"
					on={volOn}
					onClick={onToggleVolume}
				/>
				<button
					className="grid size-10 place-items-center border border-red-600 bg-red-600 text-white transition hover:brightness-110 active:scale-95"
					onClick={onEndCall}
					type="button"
				>
					<PhoneOff size={16} />
					<span className="sr-only">End call</span>
				</button>
			</div>
		</div>
	);
}

function ToggleButton({
	iconOff,
	iconOn,
	label,
	on,
	onClick,
}: {
	iconOff: ReactNode;
	iconOn: ReactNode;
	label: string;
	on: boolean;
	onClick: () => void;
}) {
	return (
		<button
			className={`grid size-10 place-items-center border transition active:scale-95 ${
				on
					? "border-white/15 bg-white/8 text-white hover:border-primary/50 hover:text-primary"
					: "border-white/8 bg-white/4 text-white/35 hover:border-white/20 hover:text-white/60"
			}`}
			onClick={onClick}
			type="button"
		>
			{on ? iconOn : iconOff}
			<span className="sr-only">{label}</span>
		</button>
	);
}

function readStoredPreferences(): MediaPreferences {
	try {
		const stored = localStorage.getItem(MEDIA_STORAGE_KEY);
		if (!stored) {
			return defaultPreferences;
		}

		const parsed = JSON.parse(stored) as Partial<MediaPreferences>;

		return {
			audioDeviceId:
				typeof parsed.audioDeviceId === "string"
					? parsed.audioDeviceId
					: defaultPreferences.audioDeviceId,
			videoDeviceId:
				typeof parsed.videoDeviceId === "string"
					? parsed.videoDeviceId
					: defaultPreferences.videoDeviceId,
			micOn:
				typeof parsed.micOn === "boolean"
					? parsed.micOn
					: defaultPreferences.micOn,
			camOn:
				typeof parsed.camOn === "boolean"
					? parsed.camOn
					: defaultPreferences.camOn,
			volOn:
				typeof parsed.volOn === "boolean"
					? parsed.volOn
					: defaultPreferences.volOn,
		};
	} catch {
		return defaultPreferences;
	}
}
