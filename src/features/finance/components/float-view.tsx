"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, PiggyBank } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatUpdated } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { NEW_ADJUSTMENT_HREF } from "../adjustments";
import type { FloatPosition } from "../float";
import { ACCOUNT_LOOKS, entryHref, statementHref } from "../model";
import { FloatDialog, type FloatTask } from "./float-dialog";
import { Panel } from "@/components/ui/panel";
import { TABLE } from "@/components/ui/table-styles";

const cell = TABLE.cell;

const Status = ({ status }: { status: string }) => {
  const look = statusLook(ACCOUNT_LOOKS, status);
  return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
};

/**
 * FIN-07: the payout float, paybill clearing balances and money in transit between them, with the
 * guided forms to record funding and sweeps (`psp.float.fund`). Float in transit should be zero
 * once every sweep lands; anything left is shown with its age.
 */
export function FloatView({
  position,
  canFund,
  canAdjust,
}: {
  position: FloatPosition;
  /** `psp.float.fund`: record funding and sweeps. */
  canFund: boolean;
  /** `psp.ledger.adjust`: prepare the adjustment that clears a shortfall. */
  canAdjust: boolean;
}) {
  const [task, setTask] = useState<FloatTask | null>(null);
  return (
    <div className="flex flex-col gap-5">
      {canFund && (
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button variant="outline" onClick={() => setTask({ kind: "START_SWEEP" })}>
            <ArrowRightLeft aria-hidden />
            Start a sweep
          </Button>
          <Button variant="accent" onClick={() => setTask({ kind: "FUND" })}>
            <PiggyBank aria-hidden />
            Record float funding
          </Button>
        </div>
      )}

      <section aria-label="Float in transit" className="grid gap-3 md:grid-cols-2">
        {position.inTransit.map((row) => {
          const leftOver = row.leftOver !== "0";
          return (
            <div
              key={row.currency}
              className={cn(
                "rounded-xl border surface-card px-5 py-4",
                leftOver ? "border-psp-warning-line" : "border-psp-line"
              )}
            >
              <p className="text-note text-psp-muted">Float in transit · {row.currency}</p>
              <p className="mt-1 text-heading font-semibold text-psp-ink">
                <Link href={statementHref(row.ledgerAccountId)} className="hover:underline">
                  <Money amount={row.balance} currency={row.currency} problem />
                </Link>
              </p>
              <p className="text-note text-psp-body">
                {row.openAmount === "0" ? (
                  "No sweep on its way"
                ) : (
                  <>
                    <Money amount={row.openAmount} currency={row.currency} /> on its way, oldest
                    since {formatUpdated(row.oldestOpenSince!)}
                  </>
                )}
              </p>
              {leftOver && (
                <p className="mt-2 text-note text-psp-ink">
                  <Money amount={row.leftOver} currency={row.currency} problem /> left over
                  {row.leftOverSince && <> since {formatUpdated(row.leftOverSince)}</>}: no open
                  sweep explains it.{" "}
                  {canAdjust ? (
                    <Link
                      href={`${NEW_ADJUSTMENT_HREF}?corrects=${encodeURIComponent(`ledger_account:${row.ledgerAccountId}`)}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      Clear it with an adjustment
                    </Link>
                  ) : (
                    "Finance clears it with an adjustment."
                  )}
                </p>
              )}
            </div>
          );
        })}
      </section>

      <Panel
        level={2}
        flush
        title="Sweeps on their way"
        note="Started from a paybill, not yet landed; oldest first"
      >
        {position.openSweeps.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead className={TABLE.head}>
                <tr>
                  <th className={cell}>Sweep</th>
                  <th className={cell}>From paybill</th>
                  <th className={cn(cell, "text-right")}>Amount</th>
                  <th className={cell}>Started</th>
                  {canFund && (
                    <th className={cell}>
                      <span className="sr-only">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {position.openSweeps.map((sweep) => (
                  <tr key={sweep.id} className="border-t border-psp-divider">
                    <td className={cell}>
                      <span className="flex flex-col">
                        <Link
                          href={entryHref(sweep.startEntryId)}
                          className="font-mono text-note font-semibold text-primary hover:underline"
                        >
                          Sweep {sweep.id}
                        </Link>
                        <span className="font-mono text-note text-psp-body">{sweep.reference}</span>
                      </span>
                    </td>
                    <td className={cell}>
                      {sweep.paybill.shortcode} · {sweep.paybill.name}
                    </td>
                    <td className={cn(cell, "text-right")}>
                      <Money
                        amount={sweep.amount}
                        currency={sweep.currency}
                        className="font-semibold"
                      />
                    </td>
                    <td className={cell}>
                      <span className="flex flex-col whitespace-nowrap">
                        <span>{sweep.startedBy.name}</span>
                        <span className="text-note text-psp-body">
                          {formatDateTime(sweep.startedAt)} · {formatUpdated(sweep.startedAt)}
                        </span>
                      </span>
                    </td>
                    {canFund && (
                      <td className={cn(cell, "text-right")}>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setTask({ kind: "COMPLETE_SWEEP", sweep })}
                        >
                          Record landing
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-6 text-body text-psp-muted">No sweep is on its way.</p>
        )}
      </Panel>

      <Panel
        level={2}
        flush
        title="Payout floats"
        note="Each funding account's float in the ledger"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-body">
            <thead className={TABLE.head}>
              <tr>
                <th className={cell}>Funding account</th>
                <th className={cn(cell, "text-right")}>Balance</th>
                <th className={cell}>Status</th>
                {canFund && (
                  <th className={cell}>
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {position.floatAccounts.map((row) => (
                <tr key={row.ledgerAccountId} className="border-t border-psp-divider">
                  <td className={cell}>
                    <span className="flex flex-col">
                      <span className="font-semibold">{row.fundingAccount.name}</span>
                      <span className="font-mono text-note text-psp-body">
                        {row.fundingAccount.identifierMasked}
                      </span>
                    </span>
                  </td>
                  <td className={cn(cell, "text-right")}>
                    <Link href={statementHref(row.ledgerAccountId)} className="hover:underline">
                      <Money amount={row.balance} currency={row.currency} problem />
                    </Link>
                  </td>
                  <td className={cell}>
                    <Status status={row.status} />
                  </td>
                  {canFund && (
                    <td className={cn(cell, "text-right")}>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={row.status !== "ACTIVE"}
                        onClick={() => setTask({ kind: "FUND", float: row })}
                      >
                        Fund
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        level={2}
        flush
        title="Paybill clearing"
        note="Money collected at each paybill, ready to sweep"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-body">
            <thead className={TABLE.head}>
              <tr>
                <th className={cell}>Paybill</th>
                <th className={cn(cell, "text-right")}>Balance</th>
                <th className={cell}>Status</th>
                {canFund && (
                  <th className={cell}>
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {position.clearingAccounts.map((row) => (
                <tr key={row.ledgerAccountId} className="border-t border-psp-divider">
                  <td className={cell}>
                    <span className="font-mono text-note">{row.paybill.shortcode}</span> ·{" "}
                    {row.paybill.name}
                  </td>
                  <td className={cn(cell, "text-right")}>
                    <Link href={statementHref(row.ledgerAccountId)} className="hover:underline">
                      <Money amount={row.balance} currency={row.currency} problem />
                    </Link>
                  </td>
                  <td className={cell}>
                    <Status status={row.status} />
                  </td>
                  {canFund && (
                    <td className={cn(cell, "text-right")}>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={row.status !== "ACTIVE" || row.balance === "0"}
                        onClick={() => setTask({ kind: "START_SWEEP", clearing: row })}
                      >
                        Sweep
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <FloatDialog
        task={task}
        floats={position.floatAccounts}
        clearings={position.clearingAccounts}
        onClose={() => setTask(null)}
      />
    </div>
  );
}
