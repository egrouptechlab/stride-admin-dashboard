import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PayoutFeePlanRegister } from "@/features/payouts/components/fee-plans";
import { payoutsApi } from "@/features/payouts/api";
import type { PayoutFeePlanListQuery } from "@/features/payouts/model";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function PayoutFeePlansPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutFeeManage)) notFound();
  const initialQuery: PayoutFeePlanListQuery = { page: 1, pageSize: DEFAULT_PAGE_SIZE };
  const [page, options] = await Promise.all([
    payoutsApi.payoutFeePlans(initialQuery).catch(() => null),
    payoutsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Payout fee plans" section="Payouts" />
      {page ? (
        <PayoutFeePlanRegister
          initial={page}
          initialQuery={initialQuery}
          currencies={options?.currencies ?? [...new Set(page.items.map((row) => row.currency))]}
        />
      ) : (
        <AlertBanner tone="warning">
          Payout fee plans could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
