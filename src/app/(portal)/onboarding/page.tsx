import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { merchantsApi } from "@/features/merchants/api";
import { MerchantRegister } from "@/features/merchants/components/merchant-register";
import type { MerchantListQuery } from "@/features/merchants/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function OnboardingPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantView)) notFound();
  const initialQuery: MerchantListQuery = { page: 1, pageSize: DEFAULT_PAGE_SIZE };
  const [page, options] = await Promise.all([
    merchantsApi.list(initialQuery).catch(() => null),
    merchantsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading
        title="Merchants"
        section="Onboarding"
        description="From first capture to live on collection and payout"
      />
      {page && options ? (
        <MerchantRegister
          initial={page}
          initialQuery={initialQuery}
          options={options}
          canCapture={hasPermission(session.grants, PERMISSIONS.merchantEdit)}
          canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
        />
      ) : (
        <AlertBanner tone="warning">
          Merchants could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
