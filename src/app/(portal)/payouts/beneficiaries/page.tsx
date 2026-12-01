import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { BeneficiariesRegister } from "@/features/payouts/components/beneficiaries-register";
import { payoutsApi } from "@/features/payouts/api";
import { DESTINATION_TYPE_LABELS, type BeneficiaryQuery } from "@/features/payouts/model";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { enumParam, idParam, textParam } from "@/lib/url-params";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { servedByMock } from "@/lib/api/data-source";

const keysOf = <T extends Record<string, string>>(labels: T) =>
  Object.keys(labels) as (keyof T & string)[];

export default async function BeneficiariesPage({
  searchParams,
}: PageProps<"/payouts/beneficiaries">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const params = await searchParams;
  const initialQuery: BeneficiaryQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    search: textParam(params.search, 120),
    merchantId: idParam(params.merchant),
    destinationType: enumParam(params.destination, keysOf(DESTINATION_TYPE_LABELS)),
    verificationStatus: enumParam(params.verification, [
      "UNVERIFIED",
      "VERIFIED",
      "NAME_MISMATCH",
      "FAILED",
    ] as const),
    status: enumParam(params.status, ["ACTIVE", "DISABLED"] as const),
  };
  const [page, options] = await Promise.all([
    payoutsApi.beneficiaries(initialQuery).catch(() => null),
    payoutsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading
        title="Beneficiaries"
        section="Payouts"
        sample={servedByMock("/payouts/beneficiaries")}
      />
      {page && options ? (
        <BeneficiariesRegister
          initial={page}
          initialQuery={initialQuery}
          merchants={options.beneficiaryMerchants}
          banks={options.banks}
          mobileProviders={options.mobileProviders}
          canManage={hasPermission(session.grants, PERMISSIONS.beneficiaryManage)}
        />
      ) : (
        <AlertBanner tone="warning">
          Beneficiaries could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
