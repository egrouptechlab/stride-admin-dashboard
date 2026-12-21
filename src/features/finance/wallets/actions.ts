"use server";
/**
 * Department wallets: open and manage them, allocate and return their budget, and pay from it,
 * through finance-service. Finance takes the caller from Identity's signed grants (the signed-in
 * user's own session), so nothing here names an actor. Proposing is for those who propose platform
 * payments, deciding and managing for those who approve them; Finance enforces its own Finance-team
 * check and refuses a second decision by the proposer (SAME_ACTOR), which shows in plain words.
 */
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { requireSession, sessionCan } from "@/lib/auth/session-server";
import { parseCentsAmount, parseWholeAmount } from "@/lib/money";
import { COULD_NOT_SAVE, type RefundWrite } from "../refunds-api";
import { PLATFORM_PROPOSED_MESSAGE, PLATFORM_STATUS_LABELS } from "../platform-payments";
import { buildProposalBody, proposalShape } from "../platform-payment-proposal";
import type { ProposePlatformPaymentBody } from "../platform-payments-api";
import { walletsApi, type WalletsApi } from "./api";
import {
  ALLOCATION_PROPOSED_MESSAGE,
  MAX_ALLOCATION_REFERENCE,
  MAX_DEPARTMENT_ID,
  MAX_DISPLAY_NAME,
  MAX_PURPOSE_CODE,
  MAX_REASON,
  MIN_REASON,
  PURPOSE_CODE,
  RETURN_RECORDED_MESSAGE,
  WALLET_OPENED_MESSAGE,
  walletRefusalMessage,
} from "./model";

const walletId = z.string().trim().min(1).max(64);
const reason = z.string().trim().min(MIN_REASON).max(MAX_REASON);
const currency = z.string().regex(/^[A-Z]{3}$/);

const openInput = z.strictObject({
  departmentId: z.string().trim().min(1).max(MAX_DEPARTMENT_ID),
  currency,
  purposeCode: z
    .string()
    .trim()
    .max(MAX_PURPOSE_CODE)
    .regex(PURPOSE_CODE, "Use letters, numbers and _"),
  displayName: z.string().trim().min(1).max(MAX_DISPLAY_NAME),
});
const statusInput = z.strictObject({
  walletId,
  change: z.enum(["suspend", "activate", "close"]),
  reason,
});
const budgetInput = z.strictObject({
  walletId,
  reference: z.string().trim().min(1).max(MAX_ALLOCATION_REFERENCE),
  amount: z.string(),
  currency,
  reason,
});
const approveInput = z.strictObject({ walletId, id: z.string().trim().min(1).max(64) });
const rejectInput = z.strictObject({ walletId, id: z.string().trim().min(1).max(64), reason });
const paymentInput = z.strictObject({ ...proposalShape, walletId, currency });

const STATUS_DONE = {
  suspend:
    "Wallet suspended. New allocations and payments are blocked; payments in flight still settle.",
  activate: "Wallet reactivated.",
  close: "Wallet closed. Its history stays for audit.",
} as const;

function reply<T>(result: RefundWrite<T>, success: (data: T) => string): ActionResult {
  if (result.ok) return actionResult(200, success(result.data));
  return actionResult(result.status, walletRefusalMessage(result.code, result.message));
}

/** Permission, then the input; `run` sees the parsed input and the wallet calls bound to the session. */
async function guarded<S extends z.ZodType>(
  allowed: readonly string[],
  refusal: string,
  schema: S,
  input: unknown,
  run: (value: z.output<S>, api: WalletsApi) => Promise<ActionResult>
): Promise<ActionResult> {
  if (!(await sessionCan(...allowed))) return actionResult(403, refusal);
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  try {
    await requireSession();
    return await run(parsed.data, await walletsApi());
  } catch (error) {
    // redirect(), notFound() and request-time bailouts are Next's to handle, not a failed save.
    unstable_rethrow(error);
    console.error("[wallets]", {
      kind: "unexpected",
      message: error instanceof Error ? error.message : String(error),
    });
    return actionResult(500, COULD_NOT_SAVE);
  }
}

const refresh = (id?: string) => {
  revalidatePath("/finance/wallets");
  if (id) revalidatePath(`/finance/wallets/${id}`);
};

/** A budget amount: whole units, at least 1, as for every other payment-sized figure. */
function wholeBudget(
  amount: string
): { ok: true; value: string } | { ok: false; result: ActionResult } {
  const typed = amount.trim();
  const whole = parseWholeAmount(typed, { min: BigInt(1) });
  const problem = !typed
    ? "Required"
    : whole === null
      ? parseWholeAmount(typed) === "0"
        ? "Enter an amount of at least 1"
        : "Whole amounts only, e.g. 50,000"
      : whole.length > 15
        ? "Too large"
        : null;
  if (problem || whole === null)
    return {
      ok: false,
      result: actionResult(422, "Check the highlighted fields", undefined, {
        amount: problem ?? "Check this field",
      }),
    };
  return { ok: true, value: whole };
}

/**
 * An amount to take back: cents are allowed, because a provider's fee can leave them in a budget
 * and a wallet closes only once it holds nothing.
 */
function returnedBudget(amount: string): ReturnType<typeof wholeBudget> {
  const parsed = parseCentsAmount(amount);
  if (parsed !== null && parsed.split(".")[0].length <= 15) return { ok: true, value: parsed };
  const problem = !amount.trim()
    ? "Required"
    : parsed !== null
      ? "Too large"
      : "Enter an amount above 0 with at most two decimals, e.g. 1,500.50";
  return {
    ok: false,
    result: actionResult(422, "Check the highlighted fields", undefined, { amount: problem }),
  };
}

export async function openWalletAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformApprove],
    "Only Finance opens wallets",
    openInput,
    input,
    async (value, api) => {
      const result = await api.open(value);
      if (result.ok) refresh();
      return reply(result, () => WALLET_OPENED_MESSAGE);
    }
  );
}

export async function changeWalletStatusAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformApprove],
    "Only Finance manages wallets",
    statusInput,
    input,
    async (value, api) => {
      const result = await api.changeStatus(value.walletId, value.change, value.reason);
      if (result.ok) refresh(value.walletId);
      return reply(result, () => STATUS_DONE[value.change]);
    }
  );
}

export async function proposeAllocationAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformPropose],
    "You can't propose allocations",
    budgetInput,
    input,
    async (value, api) => {
      const amount = wholeBudget(value.amount);
      if (!amount.ok) return amount.result;
      const result = await api.proposeAllocation(value.walletId, {
        reference: value.reference,
        amount: amount.value,
        currency: value.currency,
        reason: value.reason,
      });
      if (result.ok) refresh(value.walletId);
      return reply(result, () => ALLOCATION_PROPOSED_MESSAGE);
    }
  );
}

export async function returnBudgetAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformApprove],
    "Only Finance returns budget",
    budgetInput,
    input,
    async (value, api) => {
      const amount = returnedBudget(value.amount);
      if (!amount.ok) return amount.result;
      const result = await api.returnBudget(value.walletId, {
        reference: value.reference,
        amount: amount.value,
        currency: value.currency,
        reason: value.reason,
      });
      if (result.ok) refresh(value.walletId);
      return reply(result, () => RETURN_RECORDED_MESSAGE);
    }
  );
}

export async function approveAllocationAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformApprove],
    "Only Finance approves allocations",
    approveInput,
    input,
    async (value, api) => {
      const result = await api.decideAllocation(value.walletId, value.id);
      if (result.ok) refresh(value.walletId);
      return reply(result, () => "Allocation approved. The budget is available now.");
    }
  );
}

export async function rejectAllocationAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformApprove, PERMISSIONS.platformPropose],
    "You can't decide allocations",
    rejectInput,
    input,
    async (value, api) => {
      const result = await api.decideAllocation(value.walletId, value.id, value.reason);
      if (result.ok) refresh(value.walletId);
      return reply(result, () => "Allocation rejected.");
    }
  );
}

export async function proposeWalletPaymentAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformPropose],
    "You can't propose wallet payments",
    paymentInput,
    input,
    async (value, api) => {
      const { walletId: id, currency: wallet, ...fields } = value;
      const proposal = buildProposalBody(fields, wallet);
      if (!proposal.ok)
        return actionResult(422, "Check the highlighted fields", undefined, proposal.fieldErrors);
      const result = await api.proposePayment(id, proposal.body as ProposePlatformPaymentBody);
      if (result.ok) refresh(id);
      return reply(result, () => PLATFORM_PROPOSED_MESSAGE);
    }
  );
}

function approvedMessage(status: string): string {
  if (status === "HELD") return "Payment sent. It completes when the provider confirms.";
  if (status === "REQUESTED") return "Payment requested. It completes when the provider confirms.";
  if (status === "REFUSED")
    return "Payout wouldn't send this payment, so nothing was taken from the wallet's budget.";
  if (status === "FAILED")
    return "Payout couldn't send this payment. Nothing was taken from the wallet's budget.";
  return PLATFORM_STATUS_LABELS[status] ?? status;
}

/** What happened, then why, when Finance or the provider gave a reason. */
const failedMessage = (status: string, failureCode: string | null) =>
  failureCode
    ? `${approvedMessage(status)} ${walletRefusalMessage(failureCode, "Reason given:")}`
    : approvedMessage(status);

export async function approveWalletPaymentAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformApprove],
    "Only Finance approves wallet payments",
    approveInput,
    input,
    async (value, api) => {
      const result = await api.approvePayment(value.walletId, value.id);
      if (result.ok) refresh(value.walletId);
      // A refusal or failed send leaves nothing for the queue to show as done: answer it as a
      // conflict so the dialog keeps the words and the list reloads.
      if (result.ok && (result.data.status === "REFUSED" || result.data.status === "FAILED"))
        return actionResult(409, failedMessage(result.data.status, result.data.failureCode));
      return reply(result, (data) => approvedMessage(data.status));
    }
  );
}

export async function rejectWalletPaymentAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformApprove, PERMISSIONS.platformPropose],
    "You can't decide wallet payments",
    rejectInput,
    input,
    async (value, api) => {
      const result = await api.rejectPayment(value.walletId, value.id, value.reason);
      if (result.ok) refresh(value.walletId);
      return reply(result, () => "Wallet payment rejected. Nothing was reserved.");
    }
  );
}
