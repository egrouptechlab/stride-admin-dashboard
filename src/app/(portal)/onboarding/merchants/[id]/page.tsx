import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { merchantsApi } from "@/features/merchants/api";
import { MerchantProfileView } from "@/features/merchants/components/profile/merchant-profile";

export default async function MerchantProfilePage({
  params,
}: PageProps<"/onboarding/merchants/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantView)) notFound();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const [profile, options] = await Promise.all([
    merchantsApi.profile(id).catch(() => undefined),
    merchantsApi.options().catch(() => null),
  ]);
  if (profile === null) notFound();
  const can = (code: string) => hasPermission(session.grants, code);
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
          can={{
            edit: can(PERMISSIONS.merchantEdit),
            review: can(PERMISSIONS.kybReview),
            approve: can(PERMISSIONS.kybApprove),
            features: can(PERMISSIONS.featureManage),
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
