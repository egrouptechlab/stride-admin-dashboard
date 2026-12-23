/**
 * The Finance dashboard's choices: which waiting items need someone now, and which currency's
 * revenue the figures show. finance-service counts and sums everything; this only arranges it.
 */
import {
  ArrowDownRight,
  Ban,
  CloudOff,
  FilePenLine,
  HandCoins,
  Hourglass,
  Lock,
  Scale,
  Send,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import type { AttentionItem } from "@/components/dashboard/attention";
import type { Column } from "@/components/dashboard/column-chart";
import { formatUpdated } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import {
  balancesHref,
  findingsHref,
  holdsHref,
  RULE_LABELS,
  toCents,
  type CurrencyAmount,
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
  const frozenMerchants = data.merchantBalances.totalsByStatus.FROZEN ?? 0;
  const staleAccounts =
    data.floatPosition.staleFloatAccounts + data.floatPosition.staleClearingAccounts;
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
      id: "reversals",
      label: "Reversal results not confirmed",
      href: holdsHref({ kind: "SUSPENSE_REVERSAL", status: "CAPTURED" }),
      icon: Hourglass,
      tone: "warning",
      value: waiting.unsentReversalResults,
      detail: "Suspense reversals whose result payout-service never confirmed",
      waiting: waiting.unsentReversalResults > 0,
    },
    {
      id: "pendingRefunds",
      label: "Refunds to approve",
      href: "/finance/refunds",
      icon: Undo2,
      tone: "warning",
      value: waiting.pendingRefunds,
      detail: "Ops refunds proposed, waiting for a different user to approve",
      waiting: waiting.pendingRefunds > 0,
    },
    {
      id: "pendingPlatformPayments",
      label: "Platform payments to approve",
      href: "/finance/platform-payments",
      icon: HandCoins,
      tone: "warning",
      value: waiting.pendingPlatformPayments,
      detail: "Payments to platforms proposed, waiting for a different user to approve",
      waiting: waiting.pendingPlatformPayments > 0,
    },
    {
      id: "pendingAdjustments",
      label: "Adjustments to approve",
      href: "/finance/adjustments",
      icon: FilePenLine,
      tone: "warning",
      value: waiting.pendingAdjustments,
      detail: "Manual journals and reversals proposed, waiting for a different user to approve",
      waiting: waiting.pendingAdjustments > 0,
    },
    {
      id: "frozenMerchants",
      label: "Merchants frozen",
      href: balancesHref({ status: "FROZEN" }),
      icon: Ban,
      tone: "danger",
      value: frozenMerchants,
      detail: "Merchant accounts frozen, balances held until reviewed",
      waiting: frozenMerchants > 0,
    },
    {
      id: "staleProviderBalances",
      label: "Stale provider balances",
      href: "/finance/float",
      icon: CloudOff,
      tone: "danger",
      value: staleAccounts,
      detail: "Payout float or collection clearing accounts with no recent provider balance",
      waiting: staleAccounts > 0,
    },
  ];
}

/** How many of the ledger's own checks are failing right now, one column per check. */
export function ledgerBreaksColumns(data: Pick<FinanceDashboard, "waiting">): Column[] {
  const { ledgerBreaksByCheck } = data.waiting;
  return [
    { key: "trialBalance", label: "Trial balance", value: ledgerBreaksByCheck.trialBalanceBreaks },
    {
      key: "unbalancedEntries",
      label: "Unbalanced entries",
      value: ledgerBreaksByCheck.unbalancedEntries,
    },
    {
      key: "balanceMismatches",
      label: "Balance mismatches",
      value: ledgerBreaksByCheck.balanceMismatches,
    },
    {
      key: "reservedMismatches",
      label: "Reserved vs holds",
      value: ledgerBreaksByCheck.reservedMismatches,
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

/** The currency holding the most money (compared on exact cents), or none held at all. */
function leadingCurrency(amounts: readonly CurrencyAmount[]) {
  const cents = (row: CurrencyAmount) => toCents(row.amount) ?? BigInt(0);
  const sorted = [...amounts].sort((a, b) =>
    cents(b) > cents(a) ? 1 : cents(b) < cents(a) ? -1 : 0
  );
  const main = sorted[0] ?? null;
  return { main, others: sorted.filter((row) => row !== main).map((row) => row.currency) };
}

/**
 * The currency holding the most merchant money right now (available plus reserved), or none held
 * at all. The others are named.
 */
export function merchantBalanceCurrencies(data: Pick<FinanceDashboard, "merchantBalances">) {
  return leadingCurrency(data.merchantBalances.totalByCurrency);
}

/** The currency holding the most payout float right now, or none held at all. The others are named. */
export function floatCurrencies(data: Pick<FinanceDashboard, "floatPosition">) {
  return leadingCurrency(data.floatPosition.floatByCurrency);
}

/** The currency holding the most collection clearing right now, or none held at all. */
export function clearingCurrencies(data: Pick<FinanceDashboard, "floatPosition">) {
  return leadingCurrency(data.floatPosition.clearingByCurrency);
}

/** One charge type's fee revenue for the period, combined across source systems. */
export interface ChargeTypeFigure {
  chargeTypeId: number;
  chargeTypeName: string | null;
  count: number;
  cents: bigint;
}

/**
 * The charge types earning the most fee revenue this period, in the leading currency, highest
 * first: revenue summed on exact cents across every source system. Empty when nothing was earned.
 */
export function topChargeTypes(
  data: Pick<FinanceDashboard, "revenue" | "previousRevenue" | "byChargeType">,
  limit: number
): ChargeTypeFigure[] {
  const { main } = revenueCurrencies(data);
  if (!main) return [];
  const byChargeTypeId = new Map<number, ChargeTypeFigure>();
  for (const row of data.byChargeType) {
    if (row.ledgerAccountCode !== "FEE_REVENUE" || row.currency !== main.currency) continue;
    const cents = toCents(row.amount) ?? BigInt(0);
    const figure = byChargeTypeId.get(row.chargeTypeId);
    if (figure) {
      figure.count += row.count;
      figure.cents += cents;
      figure.chargeTypeName ??= row.chargeTypeName ?? null;
    } else {
      byChargeTypeId.set(row.chargeTypeId, {
        chargeTypeId: row.chargeTypeId,
        chargeTypeName: row.chargeTypeName ?? null,
        count: row.count,
        cents,
      });
    }
  }
  return [...byChargeTypeId.values()]
    .sort((a, b) => (b.cents > a.cents ? 1 : b.cents < a.cents ? -1 : 0))
    .slice(0, limit);
}
