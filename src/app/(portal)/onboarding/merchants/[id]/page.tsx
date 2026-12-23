import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { merchantsApi } from "@/features/merchants/api";
import { merchantSetupApi } from "@/features/merchants/setup-api";
import { configApi } from "@/features/collections/config/api";
import { identityMode as identityModeOn, testDocumentsAllowed } from "@/lib/api/identity-routes";
import { findServiceLink, type LinkedService } from "@/features/merchants/service-links";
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
  const identityMode = identityModeOn();
  const can = (code: string) => hasPermission(session.grants, code);
  const [profile, options, collection, payout, users, apiClients] = await Promise.all([
    merchantsApi.profile(id).catch(() => undefined),
    merchantsApi.options().catch(() => null),
    identityMode ? Promise.resolve(null) : merchantSetupApi.collection(id).catch(() => null),
    identityMode ? Promise.resolve(null) : merchantSetupApi.payout(id).catch(() => null),
    merchantSetupApi.users(id).catch(() => null),
    merchantSetupApi.apiClients(id).catch(() => null),
  ]);
  if (profile === null) notFound();
  // With identity, Collection and Payout own the merchant's setup: find its copy in each service
  // the viewer may read, and link to that service's merchant screen.
  const link = async (service: LinkedService, view: string) =>
    identityMode && profile && can(view)
      ? findServiceLink(service, profile.id, profile.tradingName, async (query, size) =>
          (await configApi(service)).merchants(query, size)
        )
      : null;
  const [collectionLink, payoutLink] = await Promise.all([
    link("collection", PERMISSIONS.collectionView),
    link("payout", PERMISSIONS.payoutView),
  ]);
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
          identityMode={identityMode}
          options={options}
          setup={{
            collection,
            payout,
            users,
            apiClients,
            links: { collection: collectionLink, payout: payoutLink },
          }}
          landing={landing}
          can={{
            edit: can(PERMISSIONS.merchantEdit),
            review: can(PERMISSIONS.kybReview),
            approve: can(PERMISSIONS.kybApprove),
            features: !identityMode && can(PERMISSIONS.featureManage),
            collectionFees: can(PERMISSIONS.feeManage),
            payoutFees: can(PERMISSIONS.payoutFeeManage),
            payoutView: can(PERMISSIONS.payoutView),
            collectionView: can(PERMISSIONS.collectionView),
            history: !identityMode || can(PERMISSIONS.auditView),
            testDocuments: testDocumentsAllowed(),
            enablePayouts: can(PERMISSIONS.payoutEnable),
            resync: identityMode && can(PERMISSIONS.merchantSync),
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
