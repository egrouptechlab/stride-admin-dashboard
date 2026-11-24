import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { financeApi } from "@/features/finance/api";
import { AccountsRegister } from "@/features/finance/components/accounts-register";
import type { AccountQuery } from "@/features/finance/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

/** FIN-02: every ledger account, opening its statement; `psp.ledger.view`. */
export default async function LedgerAccountsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const initialQuery: AccountQuery = { page: 1, pageSize: DEFAULT_PAGE_SIZE };
  const page = await financeApi.accounts(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading title="Ledger accounts" section="Finance" />
      {page ? (
        <AccountsRegister initial={page} initialQuery={initialQuery} />
      ) : (
        <AlertBanner tone="warning">
          Ledger accounts could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
