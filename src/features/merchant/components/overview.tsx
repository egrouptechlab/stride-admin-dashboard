import type { ServiceRead } from "@/features/collections/service/api";
import { readServiceTime } from "@/features/collections/service/model";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import type { MerchantBalance, MerchantPayoutRow, MerchantReceiptRow } from "../model";

const amount = (value: string | null, currency: string) =>
  value === null ? "—" : formatMoney(value, currency);

const time = (value: string | null) => {
  const instant = readServiceTime(value);
  return instant ? formatDateTime(instant) : "—";
};

const PAYOUT_STATUS_LOOKS: Record<string, { label: string; tone: StatusTone }> = {
  SUCCESS: { label: "Success", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  PENDING: { label: "Pending", tone: "neutral" },
  SUBMITTED: { label: "Submitted", tone: "info" },
  UNKNOWN: { label: "Unknown", tone: "warning" },
};

/** The receipt statuses an allocated row can hold here; suspense itself has no merchant yet. */
const RECEIPT_STATUS_LOOKS: Record<string, { label: string; tone: StatusTone }> = {
  ALLOCATED: { label: "Allocated", tone: "success" },
  REVERSAL_PENDING: { label: "Reversal pending", tone: "warning" },
  REVERSED: { label: "Reversed", tone: "danger" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
};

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

function RecentPayouts({ payouts }: { payouts: MerchantPayoutRow[] }) {
  if (payouts.length === 0) return <p className="text-body text-psp-muted">No payouts yet.</p>;
  return (
    <table className="w-full text-left text-note">
      <thead>
        <tr className="border-b border-psp-line text-psp-muted">
          <th className="py-2 pr-4 font-medium">Submitted</th>
          <th className="py-2 pr-4 font-medium">Destination</th>
          <th className="py-2 pr-4 font-medium">Amount</th>
          <th className="py-2 font-medium">Status</th>
        </tr>
      </thead>
      <tbody>
        {payouts.map((payout) => {
          const look = statusLook(PAYOUT_STATUS_LOOKS, payout.status);
          return (
            <tr key={payout.payoutId} className="border-b border-psp-line last:border-0">
              <td className="py-2 pr-4 text-psp-ink">{time(payout.submittedAt)}</td>
              <td className="py-2 pr-4 text-psp-ink">{payout.destinationAccount ?? "—"}</td>
              <td className="py-2 pr-4 font-mono text-psp-ink">
                {amount(payout.amount, payout.currency)}
              </td>
              <td className="py-2">
                <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function RecentCollections({ receipts }: { receipts: MerchantReceiptRow[] }) {
  if (receipts.length === 0)
    return <p className="text-body text-psp-muted">No payments received yet.</p>;
  return (
    <table className="w-full text-left text-note">
      <thead>
        <tr className="border-b border-psp-line text-psp-muted">
          <th className="py-2 pr-4 font-medium">Received</th>
          <th className="py-2 pr-4 font-medium">Reference</th>
          <th className="py-2 pr-4 font-medium">Amount</th>
          <th className="py-2 font-medium">Status</th>
        </tr>
      </thead>
      <tbody>
        {receipts.map((receipt) => {
          const look = statusLook(RECEIPT_STATUS_LOOKS, receipt.status);
          return (
            <tr key={receipt.publicId} className="border-b border-psp-line last:border-0">
              <td className="py-2 pr-4 text-psp-ink">{time(receipt.receivedAt)}</td>
              <td className="py-2 pr-4 text-psp-ink">
                {receipt.merchantBillRef ?? receipt.referenceCode ?? "—"}
              </td>
              <td className="py-2 pr-4 font-mono text-psp-ink">
                {amount(receipt.amount, receipt.currencyCode)}
              </td>
              <td className="py-2">
                <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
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
        render={(data) => <RecentPayouts payouts={data} />}
      />
      <Section
        title="Recent collections"
        result={recentCollections}
        render={(data) => <RecentCollections receipts={data} />}
      />
    </div>
  );
}
