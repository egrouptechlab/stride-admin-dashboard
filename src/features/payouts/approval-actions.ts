"use server";
/**
 * The payout approval queue (spec PAY-03; contract → Payout approval queue). Reading needs
 * `psp.payout.view`; deciding needs `psp.payout.approve`, a comment to reject, and the version the
 * approver saw. The BFF enforces four eyes and one decision per person; the portal passes its
 * refusals through with their codes.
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
import { createPayoutsApi } from "./api";
import type { ApprovalPage, ApprovalQuery } from "./model";

async function can(code: string) {
  const session = await requireSession();
  return hasPermission(session.grants, code);
}

const queueQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    queue: z.enum(["STAFF", "MERCHANT"]),
    merchantId: z.number().int().positive().optional(),
    subjectType: z.enum(["", "PAYOUT", "BATCH"]).optional(),
  })
  .strict();

export async function loadApprovalsPageAction(query: ApprovalQuery): Promise<{
  success: boolean;
  message: string;
  data: ApprovalPage | null;
}> {
  if (!(await can(PERMISSIONS.payoutView)))
    return { success: false, message: "You can't view payouts", data: null };
  const parsed = queueQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).approvals(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load the approval queue. Try again.", data: null };
  }
}

const decision = z
  .object({
    subjectType: z.enum(["payout", "batch"]),
    publicId: z.string().regex(/^[0-9a-f-]{8,40}$/i),
    decision: z.enum(["APPROVED", "REJECTED"]),
    comment: z.string().max(255).optional(),
    updatedAt: z.string().min(1),
    idempotencyKey: z.string().min(8),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.decision === "REJECTED" && (value.comment?.trim().length ?? 0) < 3)
      context.addIssue({
        code: "custom",
        path: ["comment"],
        message: "Say why it is rejected (3 to 255 characters)",
      });
  });

/** Approve or reject one payout or batch in the staff queue. */
export async function decideApprovalAction(input: unknown): Promise<ActionResult> {
  if (!(await can(PERMISSIONS.payoutApprove)))
    return actionResult(403, "Only a payout approver approves or rejects payouts");
  const parsed = decision.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the decision");
  const value = parsed.data;
  const comment = value.comment?.trim();
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).decide(
      value.subjectType,
      value.publicId,
      {
        decision: value.decision,
        ...(comment ? { comment } : {}),
        updated_at: value.updatedAt,
      },
      value.idempotencyKey
    );
    if (reply.success) revalidatePath("/payouts", "layout");
    return apiActionResult(reply, { comment: "comment" });
  } catch {
    return actionResult(500, "Could not save the decision. Try again.");
  }
}
