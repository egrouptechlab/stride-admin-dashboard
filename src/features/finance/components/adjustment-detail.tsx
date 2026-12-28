"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { decideAdjustmentAction } from "../adjustment-actions";
import { ADJUSTMENT_LOOKS, adjustmentLabel, type Adjustment } from "../adjustments";
import {
  ACCOUNT_LOOKS,
  ACCOUNT_TYPE_LABELS,
  entryHref,
  isZeroAmount,
  statementHref,
} from "../service/model";
import { TABLE } from "@/components/ui/table-styles";

const cell = TABLE.cell;

/**
 * FIN-06: one adjustment, its lines with each account as it stands now, and the decision. Another
 * person in Finance approves (which posts the entry) or rejects with a reason; the preparer sees
 * why they can't. The ledger may still refuse at approval (a balance below zero, a frozen account),
 * and the adjustment then stays waiting.
 */
export function AdjustmentDetail({
  adjustment,
  canAdjust,
}: {
  adjustment: Adjustment;
  /** The caller holds `backoffice.ledger.adjust`. */
  canAdjust: boolean;
}) {
  const router = useRouter();
  const [deciding, setDeciding] = useState<"APPROVED" | "REJECTED" | null>(null);
  const look = statusLook(ADJUSTMENT_LOOKS, adjustment.status);
  const amount = formatMoney(adjustment.totalAmount, adjustment.currency);
  const waiting = adjustment.status === "PENDING_APPROVAL";
  const label = adjustmentLabel(adjustment.id);
  const inactive = (status: string | null) => status !== null && status !== "ACTIVE";
  const blocked = adjustment.lines.filter((line) => inactive(line.account.status));
  const done = (message: string) => {
    toast.success(message);
    setDeciding(null);
    router.refresh();
  };

  const facts: [string, React.ReactNode][] = [
    [
      "Status",
      <StatusBadge key="status" tone={look.tone}>
        {look.label}
      </StatusBadge>,
    ],
    [
      "Amount",
      <Money key="amount" amount={adjustment.totalAmount} currency={adjustment.currency} />,
    ],
    [
      "Corrects",
      <span key="ref" className="font-mono text-note break-all">
        {adjustment.sourceReference}
      </span>,
    ],
    ["Prepared", `${adjustment.requestedBy.name} · ${formatDateTime(adjustment.createdAt)}`],
  ];
  if (adjustment.payoutReturn) facts.push(["Kind", "Payout return"]);
  if (adjustment.reversesEntryId)
    facts.push([
      "Reverses",
      <Link
        key="reverses"
        href={entryHref(adjustment.reversesEntryId)}
        className="font-mono font-semibold text-primary hover:underline"
      >
        LE-{adjustment.reversesEntryId}
      </Link>,
    ]);
  if (adjustment.decidedBy)
    facts.push([
      adjustment.status === "REJECTED" ? "Rejected" : "Approved",
      `${adjustment.decidedBy.name} · ${formatDateTime(adjustment.decidedAt!)}`,
    ]);
  if (adjustment.ledgerEntryId)
    facts.push([
      "Ledger entry",
      <Link
        key="entry"
        href={entryHref(adjustment.ledgerEntryId)}
        className="font-mono font-semibold text-primary hover:underline"
      >
        LE-{adjustment.ledgerEntryId}
      </Link>,
    ]);

  return (
    <div className="flex flex-col gap-5">
      {waiting && !adjustment.canDecide && (
        <p className="rounded-xl border border-psp-warning-line bg-psp-warning-soft px-4 py-3 text-body text-psp-ink">
          {adjustment.cannotDecideReason ?? "You can't decide this adjustment"}; another person in
          Finance must approve or reject it.
        </p>
      )}
      {adjustment.decisionReason && (
        <p className="rounded-xl border border-psp-line bg-psp-header px-4 py-3 text-body text-psp-ink">
          Rejected: “{adjustment.decisionReason}”
        </p>
      )}
      {waiting && blocked.length > 0 && (
        <p className="rounded-xl border border-psp-danger-line bg-psp-danger-soft px-4 py-3 text-body text-psp-ink">
          {blocked.map((line) => line.account.name).join(", ")}{" "}
          {blocked.length === 1 ? "is" : "are"} no longer active, so the ledger will refuse this
          adjustment until {blocked.length === 1 ? "it is" : "they are"} unfrozen. Reject it, or
          wait.
        </p>
      )}

      <section className="rounded-xl border border-psp-line surface-card px-5 py-4">
        <p className="mb-3 text-title text-psp-ink">{adjustment.description}</p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-body sm:grid-cols-2 xl:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-col">
              <dt className="text-note text-psp-muted">{label}</dt>
              <dd className="text-psp-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section
        aria-label="Lines"
        className="overflow-hidden rounded-xl border border-psp-line surface-card"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-body">
            <thead className={TABLE.head}>
              <tr>
                <th className={cell}>Account</th>
                <th className={cn(cell, "text-right")}>Balance now</th>
                <th className={cn(cell, "text-right")}>Debit</th>
                <th className={cn(cell, "text-right")}>Credit</th>
              </tr>
            </thead>
            <tbody>
              {adjustment.lines.map((line) => {
                const status = statusLook(ACCOUNT_LOOKS, line.account.status ?? "");
                return (
                  <tr key={line.account.id} className="border-t border-psp-divider">
                    <td className={cell}>
                      <Link
                        href={statementHref(line.account.id)}
                        className="flex flex-col hover:underline"
                      >
                        <span className="font-semibold text-primary">{line.account.name}</span>
                        <span className="text-note text-psp-body">
                          {ACCOUNT_TYPE_LABELS[line.account.accountType] ??
                            line.account.accountType}
                        </span>
                      </Link>
                      {inactive(line.account.status) && (
                        <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                      )}
                    </td>
                    <td className={cn(cell, "text-right")}>
                      {line.account.balance === null ? (
                        <span className="text-psp-muted">—</span>
                      ) : (
                        <Money
                          amount={line.account.balance}
                          currency={adjustment.currency}
                          problem
                        />
                      )}
                    </td>
                    <td className={cn(cell, "text-right")}>
                      {!isZeroAmount(line.debit) && (
                        <Money amount={line.debit} currency={adjustment.currency} />
                      )}
                    </td>
                    <td className={cn(cell, "text-right")}>
                      {!isZeroAmount(line.credit) && (
                        <Money amount={line.credit} currency={adjustment.currency} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-psp-line font-semibold">
                <td className={cell} colSpan={2}>
                  Totals
                </td>
                <td className={cn(cell, "text-right")}>
                  <Money amount={adjustment.totalAmount} currency={adjustment.currency} />
                </td>
                <td className={cn(cell, "text-right")}>
                  <Money amount={adjustment.totalAmount} currency={adjustment.currency} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {waiting && canAdjust && adjustment.canDecide && (
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button variant="outline" onClick={() => setDeciding("REJECTED")}>
            <X aria-hidden />
            Reject
          </Button>
          <Button onClick={() => setDeciding("APPROVED")}>
            <Check aria-hidden />
            Approve and post
          </Button>
        </div>
      )}

      <ConfirmActionDialog
        open={deciding === "APPROVED"}
        onClose={() => setDeciding(null)}
        question={`Approve and post ${label}?`}
        effect={`Posts ${amount} to the ledger across ${adjustment.lines.length} accounts, prepared by ${adjustment.requestedBy.name}. Balances change at once; a posted entry can only be corrected by reversing it.`}
        confirmLabel={`Post ${amount}`}
        successMessage={`${label} is posted`}
        tone="danger"
        onConfirm={() =>
          decideAdjustmentAction({ adjustmentId: adjustment.id, decision: "APPROVED" })
        }
        onDone={done}
        onStale={() => router.refresh()}
      />
      <ConfirmActionDialog
        open={deciding === "REJECTED"}
        onClose={() => setDeciding(null)}
        question={`Reject ${label}?`}
        effect={`Nothing is posted. ${adjustment.requestedBy.name} sees your reason and can prepare a corrected adjustment.`}
        confirmLabel="Reject adjustment"
        successMessage={`${label} is rejected`}
        tone="danger"
        reason={{
          label: "Reason",
          placeholder: "e.g. Wrong merchant: the payment belongs to Acme",
        }}
        onConfirm={({ reason }) =>
          decideAdjustmentAction({ adjustmentId: adjustment.id, decision: "REJECTED", reason })
        }
        onDone={done}
        onStale={() => router.refresh()}
      />
    </div>
  );
}
