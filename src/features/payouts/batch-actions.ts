"use server";
/**
 * Bulk payout files (spec PAY-02; contract → Bulk payout files). Reading needs `psp.payout.view`;
 * uploading and cancelling need `psp.payout.upload`. The file is checked here only for presence,
 * type and size; the BFF parses and validates its rows and the portal never re-reads it.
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
import { batchDetailSchema, createPayoutsApi, toBatchDetail } from "./api";
import {
  BATCH_SORT_FIELDS,
  MAX_BATCH_BYTES,
  type BatchDetail,
  type BatchListQuery,
  type BatchPage,
} from "./model";

async function can(code: string) {
  const session = await requireSession();
  return hasPermission(session.grants, code);
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    sort: z
      .object({
        by: z.enum(Object.keys(BATCH_SORT_FIELDS) as [keyof typeof BATCH_SORT_FIELDS]),
        order: z.enum(["asc", "desc"]),
      })
      .optional(),
    status: z
      .string()
      .regex(/^[A-Z_]{0,40}$/)
      .optional(),
    merchantId: z.number().int().positive().optional(),
    search: z.string().max(120).optional(),
    fromDay: day.optional(),
    toDay: day.optional(),
  })
  .strict();

export async function loadBatchesPageAction(query: BatchListQuery): Promise<{
  success: boolean;
  message: string;
  data: BatchPage | null;
}> {
  if (!(await can(PERMISSIONS.payoutView)))
    return { success: false, message: "You can't view payouts", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).batches(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load bulk files. Try again.", data: null };
  }
}

const uploadInput = z.object({
  merchantId: z.coerce.number().int().positive(),
  clientBatchReference: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{3,64}$/, "3 to 64 letters, digits, dots or dashes, no spaces"),
  currency: z.string().regex(/^[A-Z]{3}$/),
  idempotencyKey: z.string().min(8),
});

type UploadResult = ActionResult & {
  data:
    | ({ id: number } & Partial<BatchDetail> & {
          existing?: { publicId: string; clientBatchReference: string };
        })
    | null;
};

/** Uploads a CSV of payouts for a merchant; the batch (or the duplicate it clashes with) comes back. */
export async function uploadBatchAction(form: FormData): Promise<UploadResult> {
  if (!(await can(PERMISSIONS.payoutUpload)))
    return actionResult(403, "Only the payout team uploads bulk files");
  const parsed = uploadInput.safeParse(
    Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === "string"))
  );
  if (!parsed.success) return invalidInput(parsed.error, "Check the batch details");
  const file = form.get("file");
  const fileProblem = (message: string) => actionResult(422, message, undefined, { file: message });
  if (!(file instanceof File) || file.size === 0) return fileProblem("Choose a CSV file");
  if (!file.name.toLowerCase().endsWith(".csv") || !/csv|plain|^$/.test(file.type))
    return fileProblem("Upload the CSV template");
  if (file.size > MAX_BATCH_BYTES) return fileProblem("Files are at most 5 MB");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).upload(
      {
        merchant_id: value.merchantId,
        client_batch_reference: value.clientBatchReference,
        currency: value.currency,
        file: {
          name: file.name,
          mime_type: file.type || "text/csv",
          size_bytes: file.size,
          content_base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
        },
      },
      value.idempotencyKey
    );
    const result = apiActionResult(reply, {
      client_batch_reference: "clientBatchReference",
      merchant_id: "merchantId",
      currency: "currency",
    });
    if (reply.success) {
      revalidatePath("/payouts", "layout");
      const detail = toBatchDetail(batchDetailSchema.parse(reply.data));
      return { ...result, data: { id: 0, ...detail } };
    }
    const existing = (
      reply.data as { existing?: { public_id: string; client_batch_reference: string } } | null
    )?.existing;
    return existing
      ? {
          ...result,
          data: {
            id: 0,
            existing: {
              publicId: existing.public_id,
              clientBatchReference: existing.client_batch_reference,
            },
          },
        }
      : { ...result, data: null };
  } catch {
    return actionResult(500, "Could not upload the file. Try again.");
  }
}

const cancelInput = z
  .object({
    publicId: z.string().regex(/^[0-9a-f-]{8,40}$/i),
    reason: z
      .string()
      .trim()
      .min(3, "Say why (3 to 255 characters)")
      .max(255, "Say why (3 to 255 characters)"),
    updatedAt: z.string().min(1),
    idempotencyKey: z.string().min(8),
  })
  .strict();

/** Cancels a batch before processing: its payouts are cancelled and their holds released. */
export async function cancelBatchAction(input: unknown): Promise<ActionResult> {
  if (!(await can(PERMISSIONS.payoutUpload)))
    return actionResult(403, "Only the payout team cancels bulk files");
  const parsed = cancelInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).cancelBatch(
      value.publicId,
      { reason: value.reason, updated_at: value.updatedAt },
      value.idempotencyKey
    );
    if (reply.success) revalidatePath("/payouts", "layout");
    return apiActionResult(reply, { reason: "reason" });
  } catch {
    return actionResult(500, "Could not cancel the batch. Try again.");
  }
}
