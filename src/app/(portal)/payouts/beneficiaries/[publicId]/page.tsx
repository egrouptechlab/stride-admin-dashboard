import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { BeneficiaryDetailView } from "@/features/payouts/components/beneficiary-detail";
import { payoutsApi } from "@/features/payouts/api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";

export default async function BeneficiaryPage({
  params,
}: PageProps<"/payouts/beneficiaries/[publicId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const { publicId } = await params;
  if (!/^[0-9a-f-]{8,40}$/i.test(publicId)) notFound();
  const beneficiary = await payoutsApi.beneficiary(publicId).catch(() => undefined);
  if (beneficiary === null) notFound();
  return (
    <>
      <PageHeading title={beneficiary?.displayName ?? "Beneficiary"} section="Payouts" />
      {beneficiary ? (
        <BeneficiaryDetailView
          beneficiary={beneficiary}
          canManage={hasPermission(session.grants, PERMISSIONS.beneficiaryManage)}
        />
      ) : (
        <AlertBanner tone="warning">
          This beneficiary could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
