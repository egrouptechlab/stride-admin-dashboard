import { isStrongPassword } from "../../auth/password-rules";
import { type MockContext } from "../context";
import { envelope } from "../core";
import { MOCK_OTP_CODE, MOCK_PASSWORD } from "../seed";
import { revokeMockTokensFor } from "../store";
import { findAccount, stringFields } from "./accounts";
import { type ApiEnvelope } from "@/types/api";
import { type MockStore } from "@/types/db";

const RESET_TTL_MS = 30 * 60_000;
const MAX_WRONG_CODES = 5;
const INVALID_CODE = "The reset code is not valid.";
const MOCK_RESET_PHONE = "•••• ••••";

/** `POST /auth/password-reset/request`: sends an SMS code without disclosing account existence. */
export function requestPasswordReset({ request, store }: MockContext): ApiEnvelope<unknown> {
  const body = stringFields(request.body, "email");
  if (!body) return envelope(422);
  const email = body.email.trim().toLowerCase();
  // An invited (PENDING) staff member sets their first password through this flow too.
  const found = findAccount(store, email, ["ACTIVE", "PENDING"]);
  const resetUser = found?.person.email === email ? found.account : undefined;
  const expiresAt = Date.now() + RESET_TTL_MS;
  store.resetChallenges.set(email, {
    userId: resetUser?.id ?? null,
    code: MOCK_OTP_CODE,
    expiresAt,
    verifiedAt: null,
    wrongCodes: 0,
  });
  return envelope(200, {
    maskedPhone: MOCK_RESET_PHONE,
    expiresAt: new Date(expiresAt).toISOString(),
  });
}

/** `POST /auth/password-reset/verify`: verifies the OTP but does not change the password. */
export function verifyPasswordReset({ request, store }: MockContext): ApiEnvelope<unknown> {
  const body = stringFields(request.body, "email", "code");
  if (!body) return envelope(422);
  const email = body.email.trim().toLowerCase();
  const challenge = liveChallenge(store, email);
  if (!challenge || challenge.userId === null) return envelope(401, null, INVALID_CODE);
  if (body.code !== challenge.code) {
    challenge.wrongCodes += 1;
    if (challenge.wrongCodes >= MAX_WRONG_CODES) store.resetChallenges.delete(email);
    return envelope(401, null, INVALID_CODE);
  }
  challenge.verifiedAt = Date.now();
  return envelope(200);
}

/** `POST /auth/password-reset/confirm`: consumes the verified code and changes the password. */
export function confirmPasswordReset({ request, store }: MockContext): ApiEnvelope<unknown> {
  const body = stringFields(request.body, "email", "code", "newPassword");
  if (!body) return envelope(422);
  const email = body.email.trim().toLowerCase();
  const challenge = liveChallenge(store, email);
  if (
    !challenge ||
    challenge.userId === null ||
    challenge.code !== body.code ||
    challenge.verifiedAt === null
  )
    return envelope(401, null, INVALID_CODE);
  if (!isStrongPassword(body.newPassword))
    return envelope(
      422,
      null,
      "PASSWORD_TOO_WEAK: Choose a password that meets every requirement."
    );

  const { userId } = challenge;
  const history = store.passwordHistory.get(userId) ?? [
    store.passwords.get(userId) ?? MOCK_PASSWORD,
  ];
  if (history.includes(body.newPassword))
    return envelope(422, null, "PASSWORD_REUSED: Choose a password you have not used before.");

  history.push(body.newPassword);
  store.passwordHistory.set(userId, history);
  store.passwords.set(userId, body.newPassword);
  const account = store.user_account.find((row) => row.id === userId);
  if (account?.status === "PENDING") {
    account.status = "ACTIVE";
    account.updated_at = new Date().toISOString();
  }
  if (account) account.password_change_required = false;
  store.resetChallenges.delete(email);
  store.failedLogins.delete(`user:${userId}`);
  for (const [id, loginChallenge] of store.loginChallenges)
    if (loginChallenge.userId === userId) store.loginChallenges.delete(id);
  revokeMockTokensFor(userId);
  return envelope(200);
}

function liveChallenge(store: MockStore, email: string) {
  const challenge = store.resetChallenges.get(email);
  if (challenge && challenge.expiresAt <= Date.now()) store.resetChallenges.delete(email);
  return store.resetChallenges.get(email);
}
