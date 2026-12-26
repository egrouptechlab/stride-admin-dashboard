import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { messagesApi } from "@/features/collections/service/api";
import { Messages } from "@/features/collections/service/components/messages";
import { defaultMessageQuery, toMessageParams } from "@/features/collections/service/model";
import { loadPaybillOptions } from "@/features/collections/service/report";

/**
 * Raw paybill messages (COL-03) across every paybill, live from collection-service's back-office
 * route (`GET /reports/messages`).
 */
export default async function MessagesPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const query = defaultMessageQuery();
  const [page, paybills] = await Promise.all([
    (await messagesApi()).messages(toMessageParams(query)),
    loadPaybillOptions(),
  ]);
  return (
    <>
      <PageHeading title="Paybill messages" section="Collections" />
      <Messages
        initial={page.ok ? page.data : null}
        initialError={page.ok ? null : page.error}
        initialQuery={query}
        paybills={paybills}
      />
    </>
  );
}
