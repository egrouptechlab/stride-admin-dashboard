import {
  CircleHelp,
  Hourglass,
  Landmark,
  RotateCcw,
  ShieldAlert,
  Skull,
  UserCheck,
} from "lucide-react";
import { topBy, type AttentionItem } from "@/components/dashboard/attention";
import { formatUpdated } from "@/lib/format";
import type { PayoutsDashboard } from "./model";

const ago = (at: string) => formatUpdated(at).toLowerCase();

/** PAY-04's three reasons, as the team says them, with what to do about each. */
const REASONS = [
  {
    reason: "UNKNOWN",
    label: "Outcome unknown",
    hint: "Ask the provider for the status",
    icon: CircleHelp,
    tone: "danger",
  },
  {
    reason: "STUCK",
    label: "Stuck with the provider",
    hint: "Past the provider's wait limit",
    icon: Hourglass,
    tone: "warning",
  },
  {
    reason: "RETRYABLE",
    label: "Failed, can retry",
    hint: "The provider's failure wasn't final",
    icon: RotateCcw,
    tone: "warning",
  },
] as const;

/**
 * PAY-11's "Needs attention": every figure the payout team must act on now, whatever the period,
 * each opening the screen that deals with it.
 */
export function payoutAttention(data: PayoutsDashboard): AttentionItem[] {
  const { STAFF: staff, MERCHANT: merchant } = data.approvals;
  const { screening, float, webhooks } = data;
  const worst = topBy(webhooks.byMerchant, (row) => row.dead);
  return [
    {
      id: "approvals",
      label: "Payouts waiting for staff approval",
      href: "/payouts/approvals?queue=STAFF",
      icon: UserCheck,
      tone: "warning",
      value: staff.count,
      detail:
        [
          staff.oldestWaitingSince &&
            `The oldest has waited since ${ago(staff.oldestWaitingSince)}`,
          merchant.count && `${merchant.count} more wait in merchants' own approvals`,
        ]
          .filter(Boolean)
          .join(". ") || undefined,
      waiting: staff.count > 0,
    },
    ...REASONS.map(({ reason, label, hint, icon, tone }): AttentionItem => ({
      id: reason,
      label,
      href: `/payouts/attention?reason=${reason}`,
      icon,
      tone,
      value: data.attention[reason],
      detail: hint,
      waiting: data.attention[reason] > 0,
    })),
    {
      id: "screening",
      label: "Open screening results",
      href: "/payouts/screening?state=OPEN",
      icon: ShieldAlert,
      tone: screening.hit > 0 ? "danger" : "warning",
      value: screening.open,
      detail: `${screening.hit} ${screening.hit === 1 ? "hit" : "hits"} and ${screening.review} to review`,
      waiting: screening.open > 0,
    },
    {
      id: "float",
      label: "Floats below threshold",
      href: "/payouts/float",
      icon: Landmark,
      tone: "warning",
      value: float.belowThreshold,
      detail: `Of ${float.accounts} funding accounts${float.stale ? `; ${float.stale} with an old balance` : ""}`,
      waiting: float.belowThreshold > 0,
    },
    {
      id: "webhooks",
      label: "Dead webhooks",
      href: "/payouts/webhooks?status=DEAD",
      icon: Skull,
      tone: "danger",
      value: webhooks.dead,
      detail:
        [
          worst && `Most at ${worst.merchantName} (${worst.dead})`,
          webhooks.failed && `${webhooks.failed} more failed and are still retrying`,
        ]
          .filter(Boolean)
          .join(". ") || undefined,
      waiting: webhooks.dead > 0,
    },
  ];
}
