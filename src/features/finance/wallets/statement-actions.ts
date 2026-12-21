"use server";
/**
 * A department wallet's statement, reloaded when its period or page changes, and exported as CSV.
 * Read-only: the viewer's permission is checked before any call. Finance takes the caller from
 * Identity's signed grants and applies its own Finance-team check on top.
 */
import { z } from "zod";
import type { ExportResult } from "@/components/ui/export-button";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { sessionCan } from "@/lib/auth/session-server";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import type { ReportReply } from "../service/actions";
import { csvReply, EXPORT_PAGE_SIZE, everyRow, mayExport, refusal } from "../service/export-rows";
import { MAX_PAGE_SIZE, periodProblem } from "../service/model";
import { walletsApi } from "./api";
import { MOVEMENT_TYPES, type WalletStatement, type WalletStatementLine } from "./model";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const queryInput = z
  .strictObject({
    walletId: z.string().trim().min(1).max(64),
    fromDay: day,
    toDay: day,
    page: z.number().int().min(1).max(100_000),
    pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE),
  })
  .superRefine((value, ctx) => {
    const problem = periodProblem(value);
    if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["toDay"] });
  });

export async function loadWalletStatementAction(
  input: unknown
): Promise<ReportReply<WalletStatement>> {
  if (!(await sessionCan(PERMISSIONS.ledgerView)))
    return { success: false, message: "You can't view wallet statements" };
  const parsed = queryInput.safeParse(input);
  if (!parsed.success)
    return { success: false, message: parsed.error.issues[0]?.message ?? "Check the period" };
  try {
    const result = await (await walletsApi()).statement(parsed.data);
    return result.ok
      ? { success: true, data: result.data }
      : { success: false, message: result.error.message, error: result.error };
  } catch {
    return { success: false, message: "Could not reach the finance service. Try again." };
  }
}

const whole = (amount: string, currency: string) => formatMoney(amount, currency);

function columns(currency: string) {
  return [
    { label: "Time", value: (row: WalletStatementLine) => formatDateTime(row.effectiveAt) },
    {
      label: "Movement",
      value: (row: WalletStatementLine) =>
        MOVEMENT_TYPES[row.movementType]?.label ?? row.movementType,
    },
    { label: "Reference", value: (row: WalletStatementLine) => row.reference },
    { label: "Allocation", value: (row: WalletStatementLine) => row.allocationId },
    { label: "Payment", value: (row: WalletStatementLine) => row.paymentId },
    { label: "Payout", value: (row: WalletStatementLine) => row.payoutId },
    { label: "Amount", value: (row: WalletStatementLine) => whole(row.amount, currency) },
    {
      label: "Available after",
      value: (row: WalletStatementLine) => whole(row.availableAfter, currency),
    },
    {
      label: "Reserved after",
      value: (row: WalletStatementLine) => whole(row.reservedAfter, currency),
    },
    {
      label: "Done by",
      value: (row: WalletStatementLine) => (row.actorId === null ? null : `#${row.actorId}`),
    },
  ];
}

/** Every movement of the period, at the export page size, for people who may view and export reports. */
export async function exportWalletStatementAction(input: unknown): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView]))) return refusal("wallet statements");
  const parsed = queryInput.safeParse(input);
  if (!parsed.success) return { success: false, error: "Check the period" };
  let currency = "";
  const gathered = await everyRow("movements", async (page) => {
    const reply = await loadWalletStatementAction({
      ...parsed.data,
      page,
      pageSize: EXPORT_PAGE_SIZE,
    });
    if (!reply.success) return { success: false as const, message: reply.message };
    currency = reply.data.currency;
    return {
      success: true as const,
      records: reply.data.lines.records,
      totalRecords: reply.data.lines.totalRecords,
    };
  });
  return csvReply("wallet-statement", columns(currency), gathered);
}
