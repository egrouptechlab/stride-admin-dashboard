"use server";

import { z } from "zod";
import { postAuth, SERVICE_UNREACHABLE, type AuthActionResult } from "./auth-request";
import { isStrongPassword } from "./password-rules";

export interface PasswordResetRequestResult extends AuthActionResult {
  maskedPhone?: string;
  expiresAt?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const requestData = z.object({
  maskedPhone: z.string(),
  expiresAt: z.iso.datetime(),
});

/** Starts the shared email-identified, SMS-code password reset flow. */
export async function requestPasswordResetAction(
  email: string
): Promise<PasswordResetRequestResult> {
  if (typeof email !== "string" || !EMAIL.test(email.trim()))
    return { success: false, error: "Enter a valid work email address." };
  try {
    const response = await postAuth("/auth/password-reset/request", { email: email.trim() });
    if (!response.success) return { success: false, error: response.message };
    const parsed = requestData.safeParse(response.data);
    if (!parsed.success)
      return { success: false, error: "Could not start password reset. Please try again." };
    return { success: true, ...parsed.data };
  } catch {
    return SERVICE_UNREACHABLE;
  }
}

/** Verifies the reset code before the user chooses a replacement password. */
export async function verifyPasswordResetAction(
  email: string,
  code: string
): Promise<AuthActionResult> {
  if (typeof email !== "string" || !EMAIL.test(email.trim()) || !/^\d{6}$/.test(code))
    return { success: false, error: "Enter the six-digit code sent to your registered phone." };
  try {
    const response = await postAuth("/auth/password-reset/verify", {
      email: email.trim(),
      code,
    });
    return response.success ? { success: true } : { success: false, error: response.message };
  } catch {
    return SERVICE_UNREACHABLE;
  }
}

/** Confirms the new password; the backend must recheck and consume the verified code atomically. */
export async function confirmPasswordResetAction(
  email: string,
  code: string,
  newPassword: string
): Promise<AuthActionResult> {
  if (typeof email !== "string" || !EMAIL.test(email.trim()) || !/^\d{6}$/.test(code))
    return { success: false, error: "This verification code is not valid. Request a new code." };
  if (!isStrongPassword(newPassword))
    return { success: false, error: "Choose a password that meets every requirement." };
  try {
    const response = await postAuth("/auth/password-reset/confirm", {
      email: email.trim(),
      code,
      newPassword,
    });
    return response.success ? { success: true } : { success: false, error: response.message };
  } catch {
    return SERVICE_UNREACHABLE;
  }
}
