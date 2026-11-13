import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { merchantsApi } from "@/features/merchants/api";
import { merchantSetupApi } from "@/features/merchants/setup-api";
import { MerchantProfileView } from "@/features/merchants/components/profile/merchant-profile";
import { profileLanding } from "@/features/merchants/landing";

export default async function MerchantProfilePage({
  params,
  searchParams,
}: PageProps<"/onboarding/merchants/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantView)) notFound();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  // The setup and access tabs load beside the profile; each shows its own error if it fails.
  const [profile, options, collection, payout, users, apiClients] = await Promise.all([
    merchantsApi.profile(id).catch(() => undefined),
    merchantsApi.options().catch(() => null),
    merchantSetupApi.collection(id).catch(() => null),
    merchantSetupApi.payout(id).catch(() => null),
    merchantSetupApi.users(id).catch(() => null),
    merchantSetupApi.apiClients(id).catch(() => null),
  ]);
  if (profile === null) notFound();
  const can = (code: string) => hasPermission(session.grants, code);
  const query = await searchParams;
  const landing = profileLanding(query.captured, query.tab);
  return (
    <>
      <PageHeading
        title={profile?.tradingName ?? "Merchant"}
        section="Onboarding"
        description="Merchant profile"
      />
      {profile && options ? (
        <MerchantProfileView
          profile={profile}
          options={options}
          setup={{ collection, payout, users, apiClients }}
          landing={landing}
          can={{
            edit: can(PERMISSIONS.merchantEdit),
            review: can(PERMISSIONS.kybReview),
            approve: can(PERMISSIONS.kybApprove),
            features: can(PERMISSIONS.featureManage),
            collectionFees: can(PERMISSIONS.feeManage),
            payoutFees: can(PERMISSIONS.payoutFeeManage),
            payoutView: can(PERMISSIONS.payoutView),
            enablePayouts: can(PERMISSIONS.payoutEnable),
            selfId: session.user.id,
          }}
        />
      ) : (
        <AlertBanner tone="warning">
          This merchant could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
