import Link from "next/link";
import { CARD_SURFACE } from "@/components/dashboard/surface";
import type { ServiceRead } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { cn } from "@/lib/utils";
import type { MerchantPayoutRow, MerchantReceiptRow } from "../model";
import { MerchantActivityView } from "./activity";
import { PayoutsTable } from "./payout-table";
import { ReceiptsTable } from "./receipt-table";

/** The design's "View all" pill, as `ChartCard`'s own action link renders it. */
function ViewAllLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="shrink-0 rounded-full bg-psp-pastel-sky px-3.5 py-1.5 text-note font-semibold text-primary hover:bg-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary"
    >
      {label}
    </Link>
  );
}

/** One section of the Overview tab: a titled card, its data as a table, or what the service answered. */
function Section<T>({
  title,
  viewAll,
  result,
  render,
}: {
  title: string;
  viewAll: { href: string; label: string };
  result: ServiceRead<T>;
  render: (data: T) => React.ReactNode;
}) {
  return (
    <section className={cn(CARD_SURFACE, "flex flex-col gap-4 px-6 py-5")}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-title font-bold text-psp-ink">{title}</h2>
        <ViewAllLink {...viewAll} />
      </div>
      {result.ok ? render(result.data) : <ServiceErrorNotice error={result.error} />}
    </section>
  );
}

export function MerchantOverviewView({
  recentPayouts,
  recentCollections,
}: {
  recentPayouts: ServiceRead<MerchantPayoutRow[]>;
  recentCollections: ServiceRead<MerchantReceiptRow[]>;
}) {
  return (
    <div className="flex flex-col gap-5">
      <MerchantActivityView />
      <Section
        title="Recent payouts"
        viewAll={{ href: "/merchant/payouts", label: "View all payouts" }}
        result={recentPayouts}
        render={(data) => <PayoutsTable payouts={data} />}
      />
      <Section
        title="Recent collections"
        viewAll={{ href: "/merchant/collections", label: "View all collections" }}
        result={recentCollections}
        render={(data) => <ReceiptsTable receipts={data} />}
      />
    </div>
  );
}
