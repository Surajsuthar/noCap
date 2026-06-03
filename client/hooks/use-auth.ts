"use client";

import type {
	AccessTokenResponse,
	ApiResponse,
	LoginPayload,
	LoginResponse,
	MagicLinkResponse,
	OtpVerifyPayload,
	RegisterPayload,
} from "@/lib/api";
import { api } from "@/lib/api";
import { useMutationData } from "./use-mutate-data";

export function useLoginMutation(
	onSuccess?: (
		data: ApiResponse<LoginResponse>,
		variables: LoginPayload,
	) => void,
	onError?: (error: unknown, variables: LoginPayload) => void,
) {
	return useMutationData<ApiResponse<LoginResponse>, LoginPayload>(
		["auth", "login"],
		api.auth.login,
		undefined,
		onSuccess,
		onError,
	);
}

export function useVerifyOtpMutation(
	onSuccess?: (data: ApiResponse<null>, variables: OtpVerifyPayload) => void,
	onError?: (error: unknown, variables: OtpVerifyPayload) => void,
) {
	return useMutationData<ApiResponse<null>, OtpVerifyPayload>(
		["auth", "otp-verify"],
		api.auth.verifyOtp,
		undefined,
		onSuccess,
		onError,
	);
}

export function useRegisterMutation(
	onSuccess?: (
		data: ApiResponse<MagicLinkResponse>,
		variables: RegisterPayload,
	) => void,
	onError?: (error: unknown, variables: RegisterPayload) => void,
) {
	return useMutationData<ApiResponse<MagicLinkResponse>, RegisterPayload>(
		["auth", "register"],
		api.auth.register,
		undefined,
		onSuccess,
		onError,
	);
}

export function useResendMagicLinkMutation(
	onSuccess?: (
		data: ApiResponse<MagicLinkResponse>,
		variables: LoginPayload,
	) => void,
	onError?: (error: unknown, variables: LoginPayload) => void,
) {
	return useMutationData<ApiResponse<MagicLinkResponse>, LoginPayload>(
		["auth", "resend-magic-link"],
		api.auth.resendMagicLink,
		undefined,
		onSuccess,
		onError,
	);
}

export function useRefreshMutation(
	onSuccess?: (data: ApiResponse<AccessTokenResponse>, variables: void) => void,
	onError?: (error: unknown, variables: void) => void,
) {
	return useMutationData<ApiResponse<AccessTokenResponse>, void>(
		["auth", "refresh"],
		api.auth.refresh,
		undefined,
		onSuccess,
		onError,
	);
}

export function useLogoutMutation(
	onSuccess?: (data: ApiResponse<null>, variables: void) => void,
	onError?: (error: unknown, variables: void) => void,
) {
	return useMutationData<ApiResponse<null>, void>(
		["auth", "logout"],
		api.auth.logout,
		undefined,
		onSuccess,
		onError,
	);
}

export function getGoogleOAuthUrl() {
	return api.auth.googleOAuthUrl();
}
