import { ArrowRightLeft, Scale, TimerOff, UserCheck } from "lucide-react";
import type { AttentionItem } from "@/components/dashboard/attention";
import { formatUpdated } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { inTransitTile, type FinanceDashboard } from "./dashboard";
import { CHECK_NAMES, type ReconciliationCheck } from "./reconciliation";

const ago = (at: string) => formatUpdated(at).toLowerCase();

/** What waits for finance now, whatever the period: rows for what needs someone. */
export function financeAttention(data: FinanceDashboard): AttentionItem[] {
  const { reconciliation, adjustments, expiredHolds } = data;
  const failing = reconciliation.checks
    .filter((item) => item.breaks > 0)
    .map(
      (item) =>
        `${CHECK_NAMES[item.check as ReconciliationCheck]?.name ?? item.check} ${item.breaks}`
    );
  const { row, others } = inTransitTile(data.inTransit);
  const alsoLeft = others.filter((item) => item.leftOver !== "0").map((item) => item.currency);
  const leftOver = !!row && row.leftOver !== "0";
  return [
    {
      id: "breaks",
      label: "Reconciliation breaks",
      href: "/finance/reconciliation",
      icon: Scale,
      tone: "danger",
      value: reconciliation.breaks,
      detail: `${failing.join(", ")} over the last 7 days`,
      waiting: reconciliation.breaks > 0,
    },
    {
      id: "adjustments",
      label: "Adjustments to approve",
      href: "/finance/adjustments",
      icon: UserCheck,
      tone: "warning",
      value: adjustments.waiting,
      detail: adjustments.oldestPreparedAt
        ? `The oldest was prepared ${ago(adjustments.oldestPreparedAt)}`
        : undefined,
      waiting: adjustments.waiting > 0,
    },
    {
      id: "holds",
      label: "Holds past expiry",
      href: "/finance/holds?expired=true",
      icon: TimerOff,
      tone: "warning",
      value: expiredHolds.count,
      detail: `${expiredHolds.held.map((item) => formatMoney(item.amount, item.currency)).join(" and ")} held${
        expiredHolds.oldestExpiredAt
          ? `; the oldest expired ${ago(expiredHolds.oldestExpiredAt)}`
          : ""
      }`,
      waiting: expiredHolds.count > 0,
    },
    {
      id: "transit",
      label: "Float in transit",
      href: "/finance/float",
      icon: ArrowRightLeft,
      tone: "warning",
      value: row ? formatMoney(row.leftOver, row.currency) : "—",
      detail: leftOver
        ? `Left over with no sweep to explain it${row.leftOverSince ? `, since ${ago(row.leftOverSince)}` : ""}${
            alsoLeft.length ? `. Also in ${alsoLeft.join(", ")}` : ""
          }`
        : undefined,
      waiting: leftOver,
    },
  ];
}
