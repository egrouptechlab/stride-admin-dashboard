"use client";
import { ChartCard } from "@/components/dashboard/chart-card";
import { DonutChart, type DonutSlice } from "@/components/dashboard/donut-chart";
import { Empty } from "@/components/dashboard/dashboard-parts";
import { statusHues } from "@/components/dashboard/series";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import type { ServiceRead } from "@/features/collections/service/api";
import { formatCount, STATUS_LOOKS } from "@/features/collections/service/model";
import { PAYOUT_STATUS_LOOKS } from "@/features/payouts/service/model";
import { statusLook, type StatusLooks } from "@/lib/status";
import { merchantCollectionsHref, merchantPayoutsHref, type StatusCount } from "../model";

/**
 * Every status's exact count (`getMerchantStatusBreakdown`, never a page's rows) as a donut: the
 * ring is decoration, the legend carries every figure, and each slice opens that status's own
 * filtered list.
 */
function slicesFor(counts: readonly StatusCount[], looks: StatusLooks, href: (status: string) => string): DonutSlice[] {
  const rows = counts.filter((item) => item.count > 0);
  const hues = statusHues(rows.map((item) => statusLook(looks, item.status).tone));
  return rows.map((item, index) => {
    const look = statusLook(looks, item.status);
    return {
      key: item.status,
      label: look.label,
      name: look.label,
      size: item.count,
      display: formatCount(item.count),
      href: href(item.status),
      hue: hues[index],
    };
  });
}

function StatusDonut({
  title,
  counts,
  looks,
  href,
  viewAllHref,
  empty,
}: {
  title: string;
  counts: ServiceRead<StatusCount[]>;
  looks: StatusLooks;
  href: (status: string) => string;
  viewAllHref: string;
  empty: string;
}) {
  const total = counts.ok ? counts.data.reduce((sum, item) => sum + item.count, 0) : 0;
  return (
    <ChartCard title={title} action={{ href: viewAllHref, label: `View all ${title.toLowerCase()}` }}>
      {!counts.ok ? (
        <ServiceErrorNotice error={counts.error} />
      ) : total === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <DonutChart
          slices={slicesFor(counts.data, looks, href)}
          centre={{ value: formatCount(total), label: title.toLowerCase() }}
          empty={empty}
        />
      )}
    </ChartCard>
  );
}

/** The Overview tab's two status-breakdown charts: real counts, never estimated from a page. */
export function MerchantStatusCharts({
  payoutsByStatus,
  collectionsByStatus,
}: {
  payoutsByStatus: ServiceRead<StatusCount[]>;
  collectionsByStatus: ServiceRead<StatusCount[]>;
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <StatusDonut
        title="Payouts by status"
        counts={payoutsByStatus}
        looks={PAYOUT_STATUS_LOOKS}
        href={(status) =>
          merchantPayoutsHref({
            status,
            merchantTransactionId: "",
            destinationAccount: "",
            page: 1,
            size: 10,
          })
        }
        viewAllHref="/merchant/payouts"
        empty="No payouts yet."
      />
      <StatusDonut
        title="Collections by status"
        counts={collectionsByStatus}
        looks={STATUS_LOOKS.receipts}
        href={(status) => merchantCollectionsHref({ status, providerTransactionId: "", page: 1, size: 10 })}
        viewAllHref="/merchant/collections"
        empty="No payments received yet."
      />
    </div>
  );
}
