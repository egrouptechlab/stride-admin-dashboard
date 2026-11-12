import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { ReferenceLookup } from "@/features/collections/components/reference-lookup";

export default async function ReferenceLookupPage({
  searchParams,
}: PageProps<"/collections/references">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const options = await collectionsApi.options().catch(() => null);
  // A "Look up its reference" link from Payment requests opens with the code ready.
  const { paybill, code } = await searchParams;
  const initial = {
    paybillId: typeof paybill === "string" && /^\d+$/.test(paybill) ? Number(paybill) : undefined,
    code: typeof code === "string" ? code.slice(0, 40) : undefined,
  };
  return (
    <>
      <PageHeading title="Reference lookup" section="Collections" />
      {options ? (
        <ReferenceLookup
          paybills={options.paybills}
          initial={initial}
          canOpenMerchant={hasPermission(session.grants, PERMISSIONS.merchantView)}
        />
      ) : (
        <AlertBanner tone="warning">
          The paybills could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
