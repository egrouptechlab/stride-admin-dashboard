import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { MessageDetailView } from "@/features/collections/components/messages";

export default async function ProviderCallbackPage({
  params,
}: PageProps<"/collections/callbacks/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  // undefined: the read failed (shown as a warning); null: no such message (404).
  const message = await collectionsApi.message(id).catch(() => undefined);
  if (message === null) notFound();
  return (
    <>
      <PageHeading
        title={message?.receipt ?? `Callback #${id}`}
        section="Collections / Provider callbacks"
      />
      {message ? (
        <MessageDetailView
          message={message}
          canOpenMerchant={hasPermission(session.grants, PERMISSIONS.merchantView)}
        />
      ) : (
        <AlertBanner tone="warning">
          This message could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
