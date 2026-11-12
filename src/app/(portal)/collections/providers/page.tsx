import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { ProvidersPage } from "@/features/collections/components/providers";

export default async function ProvidersAndPaybillsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const providers = await collectionsApi.providers().catch(() => null);
  return (
    <>
      <PageHeading title="Providers and paybills" section="Collections" />
      {providers ? (
        <ProvidersPage
          key={providers
            .map(
              (provider) =>
                provider.updatedAt + provider.paybills.map((row) => row.updatedAt).join()
            )
            .join()}
          providers={providers}
          canManage={hasPermission(session.grants, PERMISSIONS.providerManage)}
        />
      ) : (
        <AlertBanner tone="warning">
          Providers could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
