/**
 * The Finance dashboard's choices: which waiting items need someone now, and which currency's
 * revenue the figures show. finance-service counts and sums everything; this only arranges it.
 */
import { ArrowDownRight, Hourglass, Lock, Scale, Send, TriangleAlert } from "lucide-react";
import type { AttentionItem } from "@/components/dashboard/attention";
import { formatUpdated } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import {
  findingsHref,
  holdsHref,
  RULE_LABELS,
  toCents,
  type FinanceDashboard,
  type RevenueTotals,
} from "./model";

/** "3 hours ago" as it reads mid-sentence; a date past a week keeps its month's capital. */
const ago = (at: string) => formatUpdated(at).replace(/^Just now$/, "just now");

/** What waits for finance now, whatever the period: rows for what needs someone. */
export function financeAttention(data: FinanceDashboard): AttentionItem[] {
  const { waiting } = data;
  const findings = Object.entries(waiting.openFindings).filter(([, rule]) => rule.count > 0);
  const openFindings = findings.reduce((sum, [, rule]) => sum + rule.count, 0);
  const oldestFinding = findings
    .map(([, rule]) => rule.oldestFirstSeenAt)
    .filter((at): at is string => Boolean(at))
    .sort()[0];
  const holds = waiting.oldActiveHolds;
  return [
    {
      id: "ledger",
      label: "Ledger breaks",
      href: "/finance/controls",
      icon: Scale,
      tone: "danger",
      value: waiting.ledgerBreaks,
      detail: "Checks on the ledger's own arithmetic that fail",
      waiting: waiting.ledgerBreaks > 0,
    },
    {
      id: "findings",
      label: "Open reconcile findings",
      href: findingsHref(),
      icon: TriangleAlert,
      tone: "danger",
      value: openFindings,
      detail: [
        findings
          .map(([rule, summary]) => `${RULE_LABELS[rule]?.label ?? rule} ${summary.count}`)
          .join(", "),
        oldestFinding ? `the oldest first seen ${ago(oldestFinding)}` : "",
      ]
        .filter(Boolean)
        .join("; "),
      waiting: openFindings > 0,
    },
    {
      id: "drops",
      label: "Unexplained drops",
      href: findingsHref({ status: "RESOLVED", rule: "UNEXPLAINED_DROP" }),
      icon: ArrowDownRight,
      tone: "danger",
      value: waiting.recentDrops,
      detail: "Provider balances that fell with no entry to explain it, last 7 days",
      waiting: waiting.recentDrops > 0,
    },
    {
      id: "forwards",
      label: "Payout forwards parked",
      href: holdsHref({ forward: "PENDING" }),
      icon: Send,
      tone: "warning",
      value: waiting.parkedForwards,
      detail: "Held for a payout but past their retry limit to reach payout-service",
      waiting: waiting.parkedForwards > 0,
    },
    {
      id: "holds",
      label: "Holds open too long",
      href: holdsHref(),
      icon: Lock,
      tone: "warning",
      value: holds.count,
      detail: [
        holds.amountByCurrency.map((item) => formatMoney(item.amount, item.currency)).join(" and "),
        holds.oldestCreatedAt ? `the oldest held ${ago(holds.oldestCreatedAt)}` : "",
      ]
        .filter(Boolean)
        .join("; "),
      waiting: holds.count > 0,
    },
    {
      id: "refunds",
      label: "Refund results not confirmed",
      href: holdsHref({ kind: "SUSPENSE_REFUND", status: "CAPTURED" }),
      icon: Hourglass,
      tone: "warning",
      value: waiting.unsentRefundResults,
      detail: "Suspense refunds whose result payout-service never confirmed",
      waiting: waiting.unsentRefundResults > 0,
    },
  ];
}

/**
 * The currency the period's figures show: the one with the largest fee revenue now (compared
 * on exact cents), or the previous period's when nothing moved now. The others are named.
 */
export function revenueCurrencies(data: Pick<FinanceDashboard, "revenue" | "previousRevenue">) {
  const cents = (row: RevenueTotals) => toCents(row.feeRevenue) ?? BigInt(0);
  const sorted = [...data.revenue].sort((a, b) =>
    cents(b) > cents(a) ? 1 : cents(b) < cents(a) ? -1 : 0
  );
  const main = sorted[0] ?? data.previousRevenue[0] ?? null;
  return {
    main,
    before: main ? data.previousRevenue.find((row) => row.currency === main.currency) : undefined,
    now: main ? data.revenue.find((row) => row.currency === main.currency) : undefined,
    others: sorted.filter((row) => row !== main).map((row) => row.currency),
  };
}
