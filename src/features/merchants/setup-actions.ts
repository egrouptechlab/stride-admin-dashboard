"use server";
/**
 * Server Actions for merchant users and API keys (spec ONB-09, ONB-10; contract → Onboarding
 * setup and access). Each re-checks the session and its permission before any API call, refuses
 * what the portal can check on the field, and sends the form's idempotency key and, for edits,
 * the version it was based on. The BFF enforces every rule again.
 *
 * Collection and payout setup (ONB-07, ONB-08) are server actions in
 * collections/config/actions.ts now, calling collection-service and payout-service directly.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  actionResult,
  apiActionResult,
  invalidInput,
  type ActionResult,
} from "@/lib/api/action-result";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { phoneDigitsField } from "@/lib/phone";
import { API_CLIENT_ROLE_CODES, MERCHANT_ROLE_CODES, TOKEN_TTL_MAX, TOKEN_TTL_MIN } from "./rules";
import { createMerchantSetupApi, secretReplySchema, type SetupWriteReply } from "./setup-api";

const api = () => withSessionApi(createMerchantSetupApi);
const P = PERMISSIONS;
const id = z.coerce.number().int().positive();
const key = z.uuid("Refresh the page and try again");
const version = z.string().min(1, "Refresh the page and try again");
const reason = z
  .string()
  .trim()
  .min(3, "Give a reason of at least 3 characters")
  .max(255, "Use at most 255 characters");
const text = (max: number) => z.string().trim().max(max, `Use at most ${max} characters`);
const required = (max: number) => text(max).min(1, "Required");

/** The session, or a 403 result when it lacks `code`. */
async function allowed(code: string, refusal: string): Promise<ActionResult | null> {
  const session = await requireSession();
  return hasPermission(session.grants, code) ? null : actionResult(403, refusal);
}

/** Sends one write, refreshes the merchant's pages on success, and turns failures into a 500. */
async function send(
  merchantId: number,
  call: () => Promise<SetupWriteReply>,
  failure: string,
  fields: Record<string, string> = {}
): Promise<ActionResult> {
  try {
    const reply = await call();
    if (reply.success) {
      revalidatePath("/onboarding");
      revalidatePath(`/onboarding/merchants/${merchantId}`);
    }
    return apiActionResult(reply as Parameters<typeof apiActionResult>[0], fields);
  } catch {
    return actionResult(500, failure);
  }
}

/** A 422 with messages on the form's fields, for rules the portal checks itself. */
const fieldsRefused = (
  fieldErrors: Record<string, string>,
  message = "Check the highlighted fields"
) => actionResult(422, message, undefined, fieldErrors);
const blank = (value: string | undefined | null) => (value?.trim() ? value.trim() : null);

// ---------- Users (ONB-09) ----------

const merchantRoles = z
  .array(z.string().max(40))
  .min(1, "Choose at least one role")
  .max(MERCHANT_ROLE_CODES.length, "Merchant roles only")
  .refine(
    (codes) => codes.every((code) => (MERCHANT_ROLE_CODES as readonly string[]).includes(code)),
    {
      message: "Merchant roles only",
    }
  );

const createUserInput = z.object({
  merchantId: id,
  firstName: required(80),
  middleName: text(80).optional(),
  lastName: required(80),
  email: z.email("Enter a valid email address for initial credentials"),
  phoneNumber: phoneDigitsField.optional(),
  jobTitle: text(80).optional(),
  roles: merchantRoles,
  idempotencyKey: key,
});
const userFields = {
  first_name: "firstName",
  middle_name: "middleName",
  last_name: "lastName",
  email: "email",
  phone_number: "phoneNumber",
  job_title: "jobTitle",
  roles: "roles",
};

/** Creates a merchant user with merchant roles and sends initial credentials. */
export async function createMerchantUserAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't create merchant users");
  if (refused) return refused;
  const parsed = createUserInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the user's details");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).createUser(
        value.merchantId,
        {
          first_name: value.firstName,
          middle_name: blank(value.middleName),
          last_name: value.lastName,
          email: value.email.toLowerCase(),
          phone_number: blank(value.phoneNumber),
          job_title: blank(value.jobTitle),
          roles: value.roles,
        },
        value.idempotencyKey
      ),
    "Could not create the user",
    userFields
  );
}

const userUpdateInput = z.object({
  merchantId: id,
  userId: id,
  roles: merchantRoles,
  jobTitle: text(80).optional(),
  updatedAt: version,
  idempotencyKey: key,
});

/** Replaces the user's roles at this merchant (other merchants keep theirs). */
export async function updateUserAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change merchant users");
  if (refused) return refused;
  const parsed = userUpdateInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the user's roles");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).updateUser(
        value.merchantId,
        value.userId,
        { roles: value.roles, job_title: blank(value.jobTitle), updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    "Could not save the user",
    userFields
  );
}

const userActionInput = z.object({
  merchantId: id,
  userId: id,
  action: z.enum([
    "SUSPEND",
    "REACTIVATE",
    "REMOVE",
    "UNLOCK",
    "PASSWORD_CHANGE",
    "RESEND_CREDENTIALS",
    "GRANT_PORTAL_ACCESS",
    "BLOCK_PORTAL_ACCESS",
  ]),
  reason: z.string().optional(),
  updatedAt: z.string().optional(),
  idempotencyKey: key,
});

/** Suspends, reactivates or removes a user at this merchant, unlocks them, or forces a new password. */
export async function merchantUserAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change merchant users");
  if (refused) return refused;
  const parsed = userActionInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Refresh the page and try again");
  const value = parsed.data;
  const { merchantId, userId, idempotencyKey } = value;
  if (value.action === "SUSPEND" || value.action === "REACTIVATE") {
    const why = reason.safeParse(value.reason ?? "");
    if (!why.success) return fieldsRefused({ reason: why.error.issues[0].message });
    if (!value.updatedAt) return actionResult(422, "Refresh the page and try again");
    return send(
      merchantId,
      async () =>
        (await api()).userStatus(
          merchantId,
          userId,
          { action: value.action, reason: why.data, updated_at: value.updatedAt },
          idempotencyKey
        ),
      "Could not change the user",
      { reason: "reason" }
    );
  }
  if (value.action === "GRANT_PORTAL_ACCESS" || value.action === "BLOCK_PORTAL_ACCESS") {
    const why = reason.safeParse(value.reason ?? "");
    if (!why.success) return fieldsRefused({ reason: why.error.issues[0].message });
    return send(
      merchantId,
      async () =>
        (await api()).portalAccess(
          merchantId,
          userId,
          {
            channel: "MERCHANT_PORTAL",
            status: value.action === "GRANT_PORTAL_ACCESS" ? "ACTIVE" : "BLOCKED",
            reason: why.data,
          },
          idempotencyKey
        ),
      "Could not change the user's portal access",
      { reason: "reason" }
    );
  }
  return send(
    merchantId,
    async () => {
      const client = await api();
      if (value.action === "REMOVE") return client.removeUser(merchantId, userId, idempotencyKey);
      if (value.action === "UNLOCK") return client.unlockUser(merchantId, userId, idempotencyKey);
      if (value.action === "RESEND_CREDENTIALS")
        return client.resendCredentials(merchantId, userId, idempotencyKey);
      return client.forcePasswordChange(merchantId, userId, idempotencyKey);
    },
    "Could not change the user"
  );
}

// ---------- API keys (ONB-10) ----------

/** A key's one-time secret, for the dialog that shows it once. */
export type SecretResult = ActionResult & {
  secret: { clientKey: string; clientSecret: string } | null;
};

const apiRoles = z
  .array(z.string().max(40))
  .min(1, "Choose at least one role")
  .max(API_CLIENT_ROLE_CODES.length, "Viewer or maker only")
  .refine(
    (codes) => codes.every((code) => (API_CLIENT_ROLE_CODES as readonly string[]).includes(code)),
    { message: "Viewer or maker only: integration apps never approve or manage users" }
  );
const ttl = z.coerce
  .number()
  .int("Whole seconds")
  .min(TOKEN_TTL_MIN, `Between ${TOKEN_TTL_MIN} and ${TOKEN_TTL_MAX} seconds`)
  .max(TOKEN_TTL_MAX, `Between ${TOKEN_TTL_MIN} and ${TOKEN_TTL_MAX} seconds`);
const clientInput = z.object({
  merchantId: id,
  name: required(100),
  environment: z.enum(["SANDBOX", "LIVE"]),
  tokenTtlSeconds: ttl,
  roles: apiRoles,
  idempotencyKey: key,
});
const clientFields = {
  name: "name",
  environment: "environment",
  access_token_ttl_seconds: "tokenTtlSeconds",
  roles: "roles",
};

/** The secret from a create or rotate reply; null on a replay, which never repeats it. */
function withSecret(result: ActionResult, reply: SetupWriteReply | null): SecretResult {
  const parsed = reply?.success ? secretReplySchema.safeParse(reply.data) : null;
  const secret =
    parsed?.success && parsed.data.client_secret
      ? { clientKey: parsed.data.client.client_key, clientSecret: parsed.data.client_secret }
      : null;
  return { ...result, secret };
}

/** Sends a create or rotate, keeping the reply so its one-time secret reaches the dialog. */
async function sendForSecret(
  merchantId: number,
  call: () => Promise<SetupWriteReply>,
  failure: string,
  fields: Record<string, string> = {}
): Promise<SecretResult> {
  let reply: SetupWriteReply | null = null;
  const result = await send(
    merchantId,
    async () => {
      reply = await call();
      return reply;
    },
    failure,
    fields
  );
  return withSecret(result, reply);
}

/** Creates an API client; the secret comes back once and is never stored by the portal. */
export async function createApiClientAction(input: unknown): Promise<SecretResult> {
  const refused = await allowed(P.merchantEdit, "You can't create API keys");
  if (refused) return { ...refused, secret: null };
  const parsed = clientInput.safeParse(input);
  if (!parsed.success) return { ...invalidInput(parsed.error, "Check the key"), secret: null };
  const value = parsed.data;
  return sendForSecret(
    value.merchantId,
    async () =>
      (await api()).createApiClient(
        value.merchantId,
        {
          name: value.name,
          environment: value.environment,
          access_token_ttl_seconds: value.tokenTtlSeconds,
          roles: value.roles,
        },
        value.idempotencyKey
      ),
    "Could not create the key",
    clientFields
  );
}

const clientUpdateInput = z.object({
  merchantId: id,
  clientId: id,
  name: required(100),
  tokenTtlSeconds: ttl,
  roles: apiRoles,
  updatedAt: version,
  idempotencyKey: key,
});

/** Changes a key's name, token lifetime or roles. */
export async function updateApiClientAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change API keys");
  if (refused) return refused;
  const parsed = clientUpdateInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the key");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).updateApiClient(
        value.merchantId,
        value.clientId,
        {
          name: value.name,
          access_token_ttl_seconds: value.tokenTtlSeconds,
          roles: value.roles,
          updated_at: value.updatedAt,
        },
        value.idempotencyKey
      ),
    "Could not save the key",
    clientFields
  );
}

const clientActionInput = z.object({
  merchantId: id,
  clientId: id,
  action: z.enum(["ROTATE", "SUSPEND", "REACTIVATE", "REVOKE"]),
  reason: z.string().optional(),
  updatedAt: version,
  idempotencyKey: key,
});

/** Rotates a key's secret (returned once), or suspends, reactivates or revokes it with a reason. */
export async function apiClientAction(input: unknown): Promise<SecretResult> {
  const refused = await allowed(P.merchantEdit, "You can't change API keys");
  if (refused) return { ...refused, secret: null };
  const parsed = clientActionInput.safeParse(input);
  if (!parsed.success)
    return { ...invalidInput(parsed.error, "Refresh the page and try again"), secret: null };
  const value = parsed.data;
  if (value.action === "ROTATE")
    return sendForSecret(
      value.merchantId,
      async () =>
        (await api()).rotateApiClient(
          value.merchantId,
          value.clientId,
          { updated_at: value.updatedAt },
          value.idempotencyKey
        ),
      "Could not rotate the secret"
    );
  const why = reason.safeParse(value.reason ?? "");
  if (!why.success)
    return { ...fieldsRefused({ reason: why.error.issues[0].message }), secret: null };
  const result = await send(
    value.merchantId,
    async () =>
      (await api()).apiClientStatus(
        value.merchantId,
        value.clientId,
        { action: value.action, reason: why.data, updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    "Could not change the key",
    { reason: "reason" }
  );
  return { ...result, secret: null };
}
