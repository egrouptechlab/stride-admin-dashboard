import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { MessageRegister } from "@/features/collections/components/messages";
import type { MessageListQuery } from "@/features/collections/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function PaybillMessagesPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const initialQuery: MessageListQuery = { page: 1, pageSize: DEFAULT_PAGE_SIZE };
  const [page, options] = await Promise.all([
    collectionsApi.messages(initialQuery).catch(() => null),
    collectionsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Provider callbacks" section="Collections" />
      {page && options ? (
        <MessageRegister initial={page} initialQuery={initialQuery} paybills={options.paybills} />
      ) : (
        <AlertBanner tone="warning">
          Provider callbacks could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
