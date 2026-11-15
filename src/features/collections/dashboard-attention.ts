import { Hourglass, Inbox, Skull } from "lucide-react";
import { topBy, type AttentionItem } from "@/components/dashboard/attention";
import { formatUpdated } from "@/lib/format";
import type { CollectionsDashboard } from "./model";

/**
 * COL-08's "Needs attention": what the collections team must act on now, whatever the period,
 * with the oldest and the worst named so nothing needs a panel of its own.
 */
export function collectionsAttention(data: CollectionsDashboard): AttentionItem[] {
  const { suspense, unposted, webhooks } = data;
  const oldest = unposted.oldest[0];
  const worst = topBy(webhooks.byMerchant, (row) => row.dead);
  return [
    {
      id: "suspense",
      label: "Open suspense cases",
      href: "/collections/suspense?status=OPEN",
      icon: Inbox,
      tone: suspense.pastSla > 0 ? "danger" : "warning",
      value: suspense.open,
      detail: suspense.pastSla
        ? `${suspense.pastSla} past the SLA`
        : suspense.inReview
          ? `${suspense.inReview} in review`
          : undefined,
      waiting: suspense.open > 0,
    },
    {
      id: "unposted",
      label: "Payments not yet posted to the ledger",
      href: "/collections/payments?posted=no",
      icon: Hourglass,
      tone: "warning",
      value: unposted.count,
      detail: oldest
        ? `The oldest was received ${formatUpdated(oldest.receivedAt).toLowerCase()}`
        : undefined,
      waiting: unposted.count > 0,
    },
    {
      id: "webhooks",
      label: "Dead webhooks",
      href: "/collections/webhooks?status=DEAD",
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
