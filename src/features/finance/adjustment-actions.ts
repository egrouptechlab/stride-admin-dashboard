"use server";
/**
 * FIN-06 adjustments and reversals, through finance-service. Both are maker-checker: preparing an
 * adjustment, or asking to reverse an entry, saves a proposal; only another person's approval posts
 * it. The actor is always the signed-in user (never an input), and each submission sends one
 * reference, so a double click saves once.
 */
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { requireSession, sessionCan } from "@/lib/auth/session-server";
import { eatDayToUtcRange } from "@/lib/time";
import {
  ADJUSTMENT_STATUSES,
  MAX_LINES,
  adjustmentBody,
  adjustmentLabel,
  adjustmentProblems,
  adjustmentRefusalMessage,
  type Adjustment,
  type AdjustmentAccount,
  type AdjustmentPage,
  type AdjustmentQuery,
  type AdjustmentRow,
  type EntryQuery,
  type Page,
} from "./adjustments";
import {
  adjustmentsClient,
  approveAdjustment,
  getAdjustment,
  listAdjustments,
  proposeAdjustment,
  proposeReversal,
  rejectAdjustment,
  toAdjustment,
  toAdjustmentRow,
} from "./adjustments-api";
import { COULD_NOT_SAVE, type RefundWrite } from "./refunds-api";
import { financeReportsApi } from "./service/api";
import { entryHref, type EntryRow } from "./service/model";

type Read<T> = Promise<{ success: boolean; message: string; data: T | null }>;

/** An action's result with the adjustment it saved, whose id is a UUID. */
export type AdjustmentResult = ActionResult & { adjustmentId: string | null };

const ADJUSTMENTS_PATH = "/finance/adjustments";
const reference = z.string().min(8).max(150);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const accountId = z.number().int().positive().refine(Number.isSafeInteger);
const refusedRead = { success: false, message: "You can't view the ledger", data: null } as const;

/** Permission, then the signed-in user as the actor; a failure the caller didn't expect is a 500. */
async function asActor<T>(
  permission: string,
  refusal: T,
  run: (actorId: number) => Promise<T>,
  failed: T
): Promise<T> {
  if (!(await sessionCan(permission))) return refusal;
  try {
    const { user } = await requireSession();
    return await run(user.id);
  } catch (error) {
    // redirect(), notFound() and request-time bailouts are Next's to handle, not a failed call.
    unstable_rethrow(error);
    console.error("[adjustments]", {
      kind: "unexpected",
      message: error instanceof Error ? error.message : String(error),
    });
    return failed;
  }
}

function saved(
  result: RefundWrite<{ adjustmentId: string }>,
  success: (id: string) => string
): AdjustmentResult {
  if (result.ok) {
    revalidatePath(ADJUSTMENTS_PATH, "layout");
    return {
      ...actionResult(200, success(result.data.adjustmentId)),
      adjustmentId: result.data.adjustmentId,
    };
  }
  return {
    ...actionResult(result.status, adjustmentRefusalMessage(result.code, result.message)),
    adjustmentId: null,
  };
}

const noAdjustment = (result: ActionResult): AdjustmentResult => ({
  ...result,
  adjustmentId: null,
});
const failedSave = noAdjustment(actionResult(500, COULD_NOT_SAVE));

const prepareInput = z
  .object({
    draft: z
      .object({
        currency: z.string().max(3),
        description: z.string().max(1000),
        source_reference: z.string().max(1000),
        lines: z
          .array(
            z
              .object({
                accountId: accountId.nullable(),
                debit: z.string().max(40),
                credit: z.string().max(40),
              })
              .strict()
          )
          .max(MAX_LINES + 1),
      })
      .strict(),
    idempotencyKey: reference,
  })
  .strict();

/** Saves the adjustment waiting for another person in Finance; nothing is posted yet. */
export async function prepareAdjustmentAction(input: unknown): Promise<AdjustmentResult> {
  return asActor(
    PERMISSIONS.ledgerAdjust,
    noAdjustment(actionResult(403, "Only Finance prepares adjustments")),
    async (actorId) => {
      const parsed = prepareInput.safeParse(input);
      if (!parsed.success)
        return noAdjustment(actionResult(422, "Check the adjustment and try again"));
      const { draft, idempotencyKey } = parsed.data;
      const problems = adjustmentProblems(draft);
      if (Object.keys(problems).length)
        return noAdjustment(actionResult(422, "Check the highlighted fields", undefined, problems));
      const result = await proposeAdjustment(
        adjustmentsClient(),
        actorId,
        idempotencyKey,
        adjustmentBody(draft)!
      );
      return saved(result, (id) => `${adjustmentLabel(id)} is waiting for approval`);
    },
    failedSave
  );
}

const decideInput = z
  .object({
    adjustmentId: z.uuid(),
    decision: z.enum(["APPROVED", "REJECTED"]),
    reason: z.string().max(1000).optional(),
  })
  .strict();

/** Approve (posts the entry) or reject (with a reason). Finance refuses the preparer's approval. */
export async function decideAdjustmentAction(input: unknown): Promise<AdjustmentResult> {
  return asActor(
    PERMISSIONS.ledgerAdjust,
    noAdjustment(actionResult(403, "Only Finance approves adjustments")),
    async (actorId) => {
      const parsed = decideInput.safeParse(input);
      if (!parsed.success)
        return noAdjustment(actionResult(422, "Check the decision and try again"));
      const { adjustmentId, decision } = parsed.data;
      const why = parsed.data.reason?.trim() ?? "";
      if (decision === "REJECTED" && (why.length < 3 || why.length > 200))
        return noAdjustment(
          actionResult(422, "Give a reason", undefined, {
            reason: "Give a reason of 3 to 200 characters",
          })
        );
      const label = adjustmentLabel(adjustmentId);
      const result =
        decision === "APPROVED"
          ? await approveAdjustment(adjustmentsClient(), actorId, adjustmentId)
          : await rejectAdjustment(adjustmentsClient(), actorId, adjustmentId, why);
      if (!result.ok && result.code === "ADJUSTMENT_NOT_PENDING")
        revalidatePath(ADJUSTMENTS_PATH, "layout");
      return saved(result, () =>
        decision === "APPROVED" ? `${label} is posted` : `${label} is rejected`
      );
    },
    noAdjustment(actionResult(500, "Could not record the decision. Try again."))
  );
}

const reverseInput = z
  .object({
    entryId: accountId,
    reason: z.string().trim().min(3).max(255),
    idempotencyKey: reference,
  })
  .strict();

/** Asks to reverse a posted entry: saved for another person to approve, like any adjustment. */
export async function reverseEntryAction(input: unknown): Promise<AdjustmentResult> {
  return asActor(
    PERMISSIONS.ledgerAdjust,
    noAdjustment(actionResult(403, "Only Finance reverses entries")),
    async (actorId) => {
      const parsed = reverseInput.safeParse(input);
      if (!parsed.success)
        return noAdjustment(invalidInput(parsed.error, "Give a reason of 3 to 255 characters"));
      const { entryId, reason, idempotencyKey } = parsed.data;
      const result = await proposeReversal(
        adjustmentsClient(),
        actorId,
        entryId,
        idempotencyKey,
        reason
      );
      if (result.ok) revalidatePath(entryHref(entryId), "page");
      return saved(result, (id) => `Reversal ${adjustmentLabel(id)} is waiting for approval`);
    },
    failedSave
  );
}

const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    status: z.enum(ADJUSTMENT_STATUSES).optional(),
    fromDay: day.optional(),
    toDay: day.optional(),
  })
  .strict();

/** One page of rows Finance returned whole (it caps each list at 200). */
function pageOf<T>(rows: T[], page = 1, pageSize = 20): Page<T> {
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  return {
    items: rows.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    totalItems: rows.length,
    totalPages,
  };
}

/** Whether a UTC time falls within the EAT days, either end open. */
function withinDays(at: string, fromDay?: string, toDay?: string) {
  if (!fromDay && !toDay) return true;
  const range = eatDayToUtcRange(fromDay ?? toDay!, toDay ?? fromDay);
  const time = Date.parse(at);
  return time >= Date.parse(range.from) && time < Date.parse(range.to);
}

/**
 * One status's adjustments, paged and filtered by the day they were prepared, with every status's
 * count. Finance answers each status whole (up to 200), so this asks for all three at once.
 */
export async function loadAdjustmentsPageAction(query: AdjustmentQuery): Read<AdjustmentPage> {
  return asActor(
    PERMISSIONS.ledgerView,
    refusedRead,
    async (actorId) => {
      const parsed = listQuery.safeParse(query);
      if (!parsed.success) return { success: false, message: "Check the filters", data: null };
      const { status = "PENDING_APPROVAL", page, pageSize, fromDay, toDay } = parsed.data;
      const client = adjustmentsClient();
      const reads = await Promise.all(
        ADJUSTMENT_STATUSES.map((each) => listAdjustments(client, actorId, each))
      );
      const shown = reads[ADJUSTMENT_STATUSES.indexOf(status)];
      if (!shown.ok)
        return { success: false, message: "Could not load adjustments. Try again.", data: null };
      const totals: Record<string, number> = {};
      ADJUSTMENT_STATUSES.forEach((each, index) => {
        const read = reads[index];
        if (read.ok) totals[each] = read.data.length;
      });
      const rows: AdjustmentRow[] = shown.data
        .map((view) => toAdjustmentRow(view, actorId))
        .filter((row) => withinDays(row.createdAt, fromDay, toDay));
      return { success: true, message: "OK", data: { ...pageOf(rows, page, pageSize), totals } };
    },
    { success: false, message: "Could not load adjustments. Try again.", data: null }
  );
}

/** One adjustment from the signed-in user's side; `data` is null when Finance has no such one. */
export async function loadAdjustmentAction(adjustmentId: string): Read<Adjustment> {
  return asActor(
    PERMISSIONS.ledgerView,
    refusedRead,
    async (actorId) => {
      if (!z.uuid().safeParse(adjustmentId).success)
        return { success: true, message: "Not found", data: null };
      const result = await getAdjustment(adjustmentsClient(), actorId, adjustmentId);
      if (result.ok)
        return { success: true, message: "OK", data: toAdjustment(result.data, actorId) };
      return result.error.status === 404
        ? { success: true, message: "Not found", data: null }
        : { success: false, message: "Could not load the adjustment. Try again.", data: null };
    },
    { success: false, message: "Could not load the adjustment. Try again.", data: null }
  );
}

/** The Reversals tab: REVERSAL entries, newest first, live from the ledger's entries report. */
export async function loadReversalsPageAction(query: EntryQuery): Read<Page<EntryRow>> {
  return asActor(
    PERMISSIONS.ledgerView,
    refusedRead,
    async () => {
      const parsed = listQuery.omit({ status: true }).safeParse(query);
      if (!parsed.success) return { success: false, message: "Check the filters", data: null };
      const { page = 1, pageSize = 20, fromDay = "", toDay = "" } = parsed.data;
      const result = await (
        await financeReportsApi()
      ).entries({
        page,
        pageSize,
        fromDay,
        toDay,
        entryType: "REVERSAL",
        sourceReference: "",
        currency: "",
      });
      if (!result.ok)
        return { success: false, message: "Could not load reversals. Try again.", data: null };
      const data = result.data;
      return {
        success: true,
        message: "OK",
        data: {
          items: data.records,
          page,
          pageSize,
          totalItems: data.totalRecords,
          totalPages: Math.max(1, data.totalPages),
        },
      };
    },
    { success: false, message: "Could not load reversals. Try again.", data: null }
  );
}

const accountsQuery = z
  .object({ currency: z.string().regex(/^[A-Z]{3}$/), search: z.string().max(120).optional() })
  .strict();

/** The editor's account picker: active accounts in the entry's currency, by name (first 100). */
export async function loadAdjustmentAccountsAction(query: {
  currency: string;
  search?: string;
}): Read<AdjustmentAccount[]> {
  return asActor(
    PERMISSIONS.ledgerView,
    refusedRead,
    async () => {
      const parsed = accountsQuery.safeParse(query);
      if (!parsed.success) return { success: false, message: "Choose a currency", data: null };
      const result = await (
        await financeReportsApi()
      ).accounts({
        page: 1,
        pageSize: 100,
        accountType: "",
        ownerType: "",
        ownerRef: "",
        currency: parsed.data.currency,
        status: "ACTIVE",
        search: parsed.data.search?.trim() ?? "",
        sort: "accountName",
      });
      if (!result.ok)
        return {
          success: false,
          message: "Could not load ledger accounts. Try again.",
          data: null,
        };
      return {
        success: true,
        message: "OK",
        data: result.data.records.map((row) => ({
          id: row.accountId,
          name: row.ownerName ? `${row.accountName} · ${row.ownerName}` : row.accountName,
          accountType: row.accountType,
          balance: row.balance,
          status: row.status,
        })),
      };
    },
    { success: false, message: "Could not load ledger accounts. Try again.", data: null }
  );
}
