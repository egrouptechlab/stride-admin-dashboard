import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { merchantsApi } from "@/features/merchants/api";
import { CaptureForm } from "@/features/merchants/components/capture-form";

export default async function CaptureMerchantPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantEdit)) notFound();
  const options = await merchantsApi.options().catch(() => null);
  return (
    <>
      <PageHeading
        title="Capture a merchant"
        section="Onboarding"
        description="The organisation, its addresses and its people"
      />
      {options ? (
        <CaptureForm options={options} />
      ) : (
        <AlertBanner tone="warning">
          The capture form could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
