"use server";
/**
 * Server Actions for onboarding (spec ONB-01 to ONB-06; contract → Onboarding — /merchants). Each
 * re-checks the session and the action's permission, validates what the portal can, and sends the
 * form's idempotency key; the BFF enforces the same rules again, including the KYB maker-checker
 * and approval blockers, and writes the audit row.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { testDocumentsAllowed } from "@/lib/api/identity-routes";
import {
  actionResult,
  apiActionResult,
  invalidInput,
  type ActionResult,
} from "@/lib/api/action-result";
import type { ListResult } from "@/lib/api/list";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { phoneDigitsField } from "@/lib/phone";
import { createMerchantsApi, type MerchantWriteReply } from "./api";
import {
  DOCUMENT_FILE_TYPES,
  MAX_DOCUMENT_BYTES,
  type MerchantListQuery,
  type MerchantSummary,
} from "./model";

const api = () => withSessionApi(createMerchantsApi);
const P = PERMISSIONS;
const id = z.coerce.number().int().positive();
const key = z.uuid("Refresh the page and try again");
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

/** A reply as the form's result, its field errors on fields of the same name. */
function asResult(reply: MerchantWriteReply, fields: Record<string, string> = {}): ActionResult {
  const named = Object.fromEntries(
    (reply.errors ?? []).map((error) => [error.field, fields[error.field] ?? error.field])
  );
  return apiActionResult(reply as Parameters<typeof apiActionResult>[0], named);
}

/** Sends one write, refreshes the merchant's pages on success, and turns failures into a 500. */
async function send(
  merchantId: number | null,
  call: () => Promise<MerchantWriteReply>,
  failure: string,
  fields?: Record<string, string>
): Promise<ActionResult> {
  try {
    const reply = await call();
    if (reply.success) {
      revalidatePath("/onboarding");
      if (merchantId) revalidatePath(`/onboarding/merchants/${merchantId}`);
    }
    return asResult(reply, fields);
  } catch {
    return actionResult(500, failure);
  }
}

/** Blank optional text as null, the way the BFF expects it. */
const blankToNull = <T extends Record<string, unknown>>(values: T) =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, value === "" ? null : value])
  ) as T;

const organisationInput = {
  legal_name: required(150),
  trading_name: required(150),
  organisation_type: required(40),
  registration_number: required(40),
  tax_number: text(20),
  email: text(254),
  phone_number: phoneDigitsField,
  website: text(255),
  country_code: required(2),
};
const addressInput = z.object({
  address_type: required(20),
  address_line1: required(150),
  address_line2: text(150),
  city: required(80),
  region: text(80),
  postal_code: text(20),
  country_code: required(2),
});
const personInput = z.object({
  relationship: required(30),
  position_title: text(80),
  first_name: required(80),
  middle_name: text(80),
  last_name: required(80),
  id_type: text(30),
  id_number: text(40),
  phone_number: phoneDigitsField,
  email: text(254),
});
const captureInput = z.object({
  ...organisationInput,
  addresses: z.array(addressInput).max(3),
  people: z.array(personInput).min(1, "Add at least one person").max(20),
  idempotencyKey: key,
});

export async function captureMerchantAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't capture merchants");
  if (refused) return refused;
  const parsed = captureInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the merchant's details");
  const { idempotencyKey, addresses, people, ...organisation } = parsed.data;
  return send(
    null,
    async () =>
      (await api()).capture(
        {
          ...blankToNull(organisation),
          addresses: addresses.map(blankToNull),
          people: people.map((person) => blankToNull(person)),
        },
        idempotencyKey
      ),
    "Could not capture the merchant"
  );
}

const updateInput = z.object({
  merchantId: id,
  ...organisationInput,
  updatedAt: z.string().min(1),
  idempotencyKey: key,
});

export async function updateMerchantAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't edit merchants");
  if (refused) return refused;
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the merchant's details");
  const { merchantId, updatedAt, idempotencyKey, ...organisation } = parsed.data;
  return send(
    merchantId,
    async () =>
      (await api()).update(
        merchantId,
        { ...blankToNull(organisation), updated_at: updatedAt },
        idempotencyKey
      ),
    "Could not save the merchant"
  );
}

export async function saveAddressAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't edit merchants");
  if (refused) return refused;
  const parsed = addressInput.extend({ merchantId: id, idempotencyKey: key }).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the address");
  const { merchantId, idempotencyKey, ...address } = parsed.data;
  return send(
    merchantId,
    async () => (await api()).saveAddress(merchantId, blankToNull(address), idempotencyKey),
    "Could not save the address"
  );
}

export async function addPersonAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't edit merchants");
  if (refused) return refused;
  const parsed = personInput.extend({ merchantId: id, idempotencyKey: key }).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the person's details");
  const { merchantId, idempotencyKey, ...person } = parsed.data;
  return send(
    merchantId,
    async () => (await api()).addPerson(merchantId, blankToNull(person), idempotencyKey),
    "Could not add the person"
  );
}

export async function removePersonAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't edit merchants");
  if (refused) return refused;
  const parsed = z.object({ merchantId: id, linkId: id, idempotencyKey: key }).safeParse(input);
  if (!parsed.success) return actionResult(422, "Choose a person");
  const { merchantId, linkId, idempotencyKey } = parsed.data;
  return send(
    merchantId,
    async () => (await api()).removePerson(merchantId, linkId, idempotencyKey),
    "Could not remove the person"
  );
}

const uploadInput = z.object({
  merchantId: id,
  ownerType: z.enum(["ORGANISATION", "PERSON"]),
  personId: z.coerce.number().int().positive().optional(),
  documentType: required(40),
  documentNumber: text(40),
  idempotencyKey: key,
});

/** Uploads a KYC document (ONB-04): PDF, JPEG or PNG up to 10 MB, checked here before sending. */
export async function uploadDocumentAction(form: FormData): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't upload documents");
  if (refused) return refused;
  const parsed = uploadInput.safeParse({
    ...Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === "string")),
    personId: form.get("personId") || undefined,
  });
  if (!parsed.success) return invalidInput(parsed.error, "Check the document's details");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return actionResult(422, "Choose a file", undefined, { file: "Choose a file" });
  if (!(DOCUMENT_FILE_TYPES as readonly string[]).includes(file.type))
    return actionResult(422, "Upload a PDF, JPEG or PNG", undefined, {
      file: "Upload a PDF, JPEG or PNG",
    });
  if (file.size > MAX_DOCUMENT_BYTES)
    return actionResult(422, "Files are at most 10 MB", undefined, {
      file: "Files are at most 10 MB",
    });
  const value = parsed.data;
  const content = Buffer.from(await file.arrayBuffer()).toString("base64");
  return send(
    value.merchantId,
    async () =>
      (await api()).upload(
        value.merchantId,
        {
          owner_type: value.ownerType,
          person_id: value.ownerType === "PERSON" ? (value.personId ?? null) : null,
          document_type: value.documentType,
          document_number: value.documentNumber || null,
          file: {
            name: file.name,
            mime_type: file.type,
            size_bytes: file.size,
            content_base64: content,
          },
        },
        value.idempotencyKey
      ),
    "Could not upload the document",
    {
      document_type: "documentType",
      document_number: "documentNumber",
      person_id: "personId",
      file: "file",
    }
  );
}

/** Records a development-only KYB reference without transmitting or storing file bytes. */
export async function recordTestDocumentAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't record documents");
  if (refused) return refused;
  if (!testDocumentsAllowed()) return actionResult(503, "Document storage is not configured yet.");
  const parsed = z
    .object({
      merchantId: id,
      ownerType: z.enum(["ORGANISATION", "PERSON"]),
      personId: id.nullable(),
      documentType: required(40),
      documentNumber: text(40),
      mimeType: z.enum(DOCUMENT_FILE_TYPES),
      sizeBytes: z.number().int().min(1).max(MAX_DOCUMENT_BYTES),
      idempotencyKey: key,
    })
    .safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the document details");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).upload(
        value.merchantId,
        {
          owner_type: value.ownerType,
          person_id: value.ownerType === "PERSON" ? value.personId : null,
          document_type: value.documentType,
          document_number: value.documentNumber || null,
          file: {
            url: `https://documents.example.invalid/kyb/${crypto.randomUUID()}`,
            mime_type: value.mimeType,
            size_bytes: value.sizeBytes,
          },
        },
        value.idempotencyKey
      ),
    "Could not record the test document"
  );
}

/** A short-lived link to preview a document. */
export async function documentLinkAction(
  merchantId: number,
  documentId: number
): Promise<{ success: boolean; message: string; data: string | null }> {
  const session = await requireSession();
  if (!hasPermission(session.grants, P.merchantView))
    return { success: false, message: "You can't view merchants", data: null };
  try {
    const url = await (await api()).fileLink(merchantId, documentId);
    return url
      ? { success: true, message: "OK", data: url }
      : { success: false, message: "The file isn't available", data: null };
  } catch {
    return { success: false, message: "Could not open the file", data: null };
  }
}

const reviewInput = z
  .object({
    merchantId: id,
    documentId: id,
    decision: z.enum(["ACCEPTED", "REJECTED"]),
    reason: z.string().optional(),
    updatedAt: z.string().min(1),
    idempotencyKey: key,
  })
  .refine(
    (value) => value.decision === "ACCEPTED" || reason.safeParse(value.reason ?? "").success,
    {
      path: ["reason"],
      message: "Give a reason of at least 3 characters",
    }
  );

export async function reviewDocumentAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.kybReview, "You can't review documents");
  if (refused) return refused;
  const parsed = reviewInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason for the rejection");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).review(
        value.merchantId,
        value.documentId,
        {
          decision: value.decision,
          reason: value.decision === "REJECTED" ? value.reason!.trim() : null,
          updated_at: value.updatedAt,
        },
        value.idempotencyKey
      ),
    "Could not save the review"
  );
}

const checkInput = z
  .object({
    merchantId: id,
    subjectType: z.enum(["ORGANISATION", "PERSON", "DOCUMENT"]),
    subjectId: id,
    mode: z.enum(["RUN", "MANUAL"]),
    result: z.enum(["PASS", "FAIL", "REVIEW", "ERROR"]).optional(),
    note: z.string().optional(),
    idempotencyKey: key,
  })
  .refine((value) => value.mode === "RUN" || value.result, {
    path: ["result"],
    message: "Choose the result",
  })
  .refine((value) => value.mode === "RUN" || reason.safeParse(value.note ?? "").success, {
    path: ["note"],
    message: "Say what was checked (at least 3 characters)",
  });

export async function recordCheckAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.kybReview, "You can't run checks");
  if (refused) return refused;
  const parsed = checkInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the details of the check");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).check(
        value.merchantId,
        {
          subject_type: value.subjectType,
          subject_id: value.subjectId,
          mode: value.mode,
          ...(value.mode === "MANUAL" ? { result: value.result, note: value.note!.trim() } : {}),
        },
        value.idempotencyKey
      ),
    "Could not record the check",
    { subject_id: "subjectId", subject_type: "subjectType" }
  );
}

const kybInput = z
  .object({
    merchantId: id,
    decision: z.enum(["APPROVE", "REJECT"]),
    reason: z.string().optional(),
    updatedAt: z.string().min(1),
    idempotencyKey: key,
  })
  .refine((value) => value.decision === "APPROVE" || reason.safeParse(value.reason ?? "").success, {
    path: ["reason"],
    message: "Give a reason of at least 3 characters",
  });

/** Approves or rejects KYB (ONB-05). The BFF refuses the merchant's capturer and lists blockers. */
export async function decideKybAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.kybApprove, "You can't decide KYB");
  if (refused) return refused;
  const parsed = kybInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason for the rejection");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).decideKyb(
        value.merchantId,
        {
          decision: value.decision,
          reason: value.decision === "REJECT" ? value.reason!.trim() : null,
          updated_at: value.updatedAt,
        },
        value.idempotencyKey
      ),
    "Could not save the KYB decision"
  );
}

const featureInput = z
  .object({
    merchantId: id,
    feature: z.enum(["COLLECTION", "PAYOUT"]),
    action: z.enum(["ENABLE", "SUSPEND", "REACTIVATE"]),
    reason: z.string().optional(),
    idempotencyKey: key,
  })
  .refine((value) => value.action === "ENABLE" || reason.safeParse(value.reason ?? "").success, {
    path: ["reason"],
    message: "Give a reason of at least 3 characters",
  });

/** Switches a PSP feature on, or suspends or reactivates it (ONB-06). */
export async function changeFeatureAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.featureManage, "You can't change PSP features");
  if (refused) return refused;
  const parsed = featureInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason for the change");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).feature(
        value.merchantId,
        {
          feature: value.feature,
          action: value.action,
          reason: value.action === "ENABLE" ? null : value.reason!.trim(),
        },
        value.idempotencyKey
      ),
    "Could not change the feature"
  );
}

/** One page of the merchant list, for paging and filters after the first server render. */
export async function loadMerchantsPageAction(
  query: MerchantListQuery
): Promise<ListResult<MerchantSummary>> {
  const session = await requireSession();
  if (!hasPermission(session.grants, P.merchantView))
    return { success: false, message: "You can't view merchants", data: null };
  try {
    return { success: true, message: "OK", data: await (await api()).list(query) };
  } catch {
    return {
      success: false,
      message: "Could not load merchants. Check the filters and try again.",
      data: null,
    };
  }
}
