import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasAnyPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { enumParam, idParam, textParam } from "@/lib/url-params";
import { financeApi } from "@/features/finance/api";
import { HoldsRegister } from "@/features/finance/components/holds-register";
import type { HoldQuery } from "@/features/finance/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

/** FIN-05: holds on merchants' money; ledger or payout viewers, read-only. */
export default async function HoldsPage({ searchParams }: PageProps<"/finance/holds">) {
  const session = await requireSession();
  if (!hasAnyPermission(session.grants, [PERMISSIONS.ledgerView, PERMISSIONS.payoutView]))
    notFound();
  const params = await searchParams;
  const initialQuery: HoldQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    status: enumParam(params.status, ["ACTIVE", "CAPTURED", "RELEASED"] as const) ?? "ACTIVE",
    merchantId: idParam(params.merchant),
    expired: params.expired === "true" || undefined,
  };
  const page = await financeApi.holds(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading title="Holds" section="Finance" />
      {page ? (
        <HoldsRegister
          initial={page}
          initialQuery={initialQuery}
          merchantName={textParam(params.merchant_name, 80)}
        />
      ) : (
        <AlertBanner tone="warning">
          Holds could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
