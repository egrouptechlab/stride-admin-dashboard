import type { ServiceRead } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { formatMoney } from "@/lib/money";
import type { MerchantBalance, MerchantPayoutRow, MerchantReceiptRow } from "../model";
import { PayoutsTable } from "./payout-table";
import { ReceiptsTable } from "./receipt-table";

const amount = (value: string | null, currency: string) =>
  value === null ? "—" : formatMoney(value, currency);

function BalanceCards({ balances }: { balances: MerchantBalance[] }) {
  if (balances.length === 0)
    return <p className="text-body text-psp-muted">No balance yet: nothing has settled.</p>;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {balances.map((balance) => (
        <div
          key={balance.currencyCode}
          className="rounded-xl border border-psp-line surface-card p-4 shadow-sm"
        >
          <p className="text-note font-semibold text-psp-muted">{balance.currencyCode}</p>
          <p className="mt-1 text-h3 font-semibold text-psp-ink">
            {amount(balance.available, balance.currencyCode)}
          </p>
          <p className="mt-1 text-note text-psp-muted">
            {amount(balance.reserved, balance.currencyCode)} reserved
          </p>
        </div>
      ))}
    </div>
  );
}

/** One section of the Overview: its heading, then its data or what the service answered. */
function Section<T>({
  title,
  result,
  render,
}: {
  title: string;
  result: ServiceRead<T>;
  render: (data: T) => React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-h4 font-semibold text-psp-ink">{title}</h2>
      {result.ok ? render(result.data) : <ServiceErrorNotice error={result.error} />}
    </section>
  );
}

export function MerchantOverviewView({
  balances,
  recentPayouts,
  recentCollections,
}: {
  balances: ServiceRead<MerchantBalance[]>;
  recentPayouts: ServiceRead<MerchantPayoutRow[]>;
  recentCollections: ServiceRead<MerchantReceiptRow[]>;
}) {
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Balance"
        result={balances}
        render={(data) => <BalanceCards balances={data} />}
      />
      <Section
        title="Recent payouts"
        result={recentPayouts}
        render={(data) => <PayoutsTable payouts={data} />}
      />
      <Section
        title="Recent collections"
        result={recentCollections}
        render={(data) => <ReceiptsTable receipts={data} />}
      />
    </div>
  );
}
