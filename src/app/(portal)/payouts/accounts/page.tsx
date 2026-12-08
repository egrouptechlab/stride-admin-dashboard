import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { payoutLookupApi } from "@/features/payouts/service/api";
import {
  MerchantPicker,
  PayoutAccounts,
} from "@/features/payouts/service/components/payout-accounts";
import { loadPayoutMerchantOptions } from "@/features/payouts/service/report";

/** The payout sources assigned to the chosen merchant (`GET /ops/payouts/accounts`). */
export default async function PayoutAccountsPage({ searchParams }: PageProps<"/payouts/accounts">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const raw = (await searchParams).merchant;
  const chosen = typeof raw === "string" && /^\d{1,18}$/.test(raw) ? raw : "";
  const [merchants, accounts] = await Promise.all([
    loadPayoutMerchantOptions().catch(() => null),
    chosen ? (await payoutLookupApi()).accounts(Number(chosen)) : null,
  ]);
  const merchantName =
    merchants?.find((merchant) => String(merchant.id) === chosen)?.label ?? `merchant ${chosen}`;
  return (
    <>
      <PageHeading
        title="Payout accounts"
        section="Payouts"
        description="Where a merchant's payouts are sent from"
      />
      <div className="flex flex-col gap-4">
        <MerchantPicker merchants={merchants} merchantId={chosen} />
        {accounts === null ? (
          <p className="text-body text-psp-muted">Choose a merchant to see its payout accounts.</p>
        ) : accounts.ok ? (
          <PayoutAccounts accounts={accounts.data} merchantName={merchantName} />
        ) : (
          <ServiceErrorNotice error={accounts.error} />
        )}
      </div>
    </>
  );
}
