import { env } from "@/env";

export type ApiResponse<T> = {
	success: boolean;
	message: string;
	data?: T | null;
	error?: string | null;
};

type ApiFetchOptions = Omit<RequestInit, "body"> & {
	body?: unknown;
};

const API_BASE_URL = env.NEXT_PUBLIC_API_BASE_URL.replace(/\/$/, "");

export type MagicLinkResponse = {
	message: string;
	magic_link?: string | null;
};

export type LoginResponse = {
	request_id: number;
};

export type AccessTokenResponse = {
	access_token: string;
	token_type: string;
};

export type LoginPayload = {
	email: string;
};

export type OtpVerifyPayload = {
	identifier: string;
	otp: string;
};

export type RegisterPayload = {
	first_name: string;
	last_name: string;
	email: string;
	dob: string;
};

function formatApiDetail(detail: unknown): string | null {
	if (typeof detail === "string") {
		return detail;
	}

	if (Array.isArray(detail)) {
		return detail
			.map((item) => {
				if (
					item &&
					typeof item === "object" &&
					"msg" in item &&
					typeof item.msg === "string"
				) {
					return item.msg;
				}

				return null;
			})
			.filter(Boolean)
			.join(" ");
	}

	return null;
}

function getErrorMessage(payload: unknown, fallback: string): string {
	if (!payload || typeof payload !== "object") {
		return fallback;
	}

	if (
		"message" in payload &&
		typeof payload.message === "string" &&
		payload.message
	) {
		return payload.message;
	}

	if (
		"error" in payload &&
		typeof payload.error === "string" &&
		payload.error
	) {
		return payload.error;
	}

	if ("detail" in payload) {
		return formatApiDetail(payload.detail) ?? fallback;
	}

	return fallback;
}

export class ApiError extends Error {
	status: number;

	constructor(message: string, status: number) {
		super(message);
		this.name = "ApiError";
		this.status = status;
	}
}

function getApiUrl(path: string): string {
	return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

function getWsUrl(path: string): string {
	const url = new URL(path, API_BASE_URL);
	url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
	return url.toString();
}

async function apiFetch<T>(
	path: string,
	{ body, headers, ...options }: ApiFetchOptions = {},
): Promise<ApiResponse<T>> {
	const response = await fetch(getApiUrl(path), {
		...options,
		body: body === undefined ? undefined : JSON.stringify(body),
		credentials: "include",
		headers: {
			Accept: "application/json",
			...(body === undefined ? {} : { "Content-Type": "application/json" }),
			...headers,
		},
	});

	const payload = (await response.json().catch(() => null)) as
		| ApiResponse<T>
		| Record<string, unknown>
		| null;

	if (!response.ok) {
		throw new ApiError(
			getErrorMessage(payload, "Something went wrong. Try again."),
			response.status,
		);
	}

	if (!payload || !("success" in payload)) {
		throw new ApiError("Unexpected server response.", response.status);
	}

	if (!payload.success) {
		throw new ApiError(
			getErrorMessage(payload, "Something went wrong. Try again."),
			response.status,
		);
	}

	return payload as ApiResponse<T>;
}

export const api = {
	auth: {
		login(payload: LoginPayload) {
			return apiFetch<LoginResponse>("/api/auth/login", {
				method: "POST",
				body: payload,
			});
		},

		verifyOtp(payload: OtpVerifyPayload) {
			return apiFetch<null>("/api/auth/otp-verify", {
				method: "POST",
				body: payload,
			});
		},

		register(payload: RegisterPayload) {
			return apiFetch<MagicLinkResponse>("/api/auth/signup", {
				method: "POST",
				body: payload,
			});
		},

		resendMagicLink(payload: LoginPayload) {
			return apiFetch<MagicLinkResponse>("/api/auth/resend", {
				method: "POST",
				body: payload,
			});
		},

		refresh() {
			return apiFetch<AccessTokenResponse>("/api/auth/refresh", {
				method: "POST",
			});
		},

		logout() {
			return apiFetch<null>("/api/auth/logout", {
				method: "POST",
			});
		},

		googleOAuthUrl() {
			return getApiUrl("/api/auth/oauth2/google");
		},
	},

	ws: {
		signalingUrl() {
			return getWsUrl("/api/ws");
		},

		connectSignaling() {
			return new WebSocket(getWsUrl("/api/ws"));
		},
	},
};
