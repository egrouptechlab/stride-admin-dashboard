import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { textParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { AccountsRegister } from "@/features/finance/service/components/accounts-register";
import {
  ACCOUNT_TYPE_LABELS,
  defaultAccountsQuery,
  OWNER_TYPE_LABELS,
  type AccountsQuery,
} from "@/features/finance/service/model";

const known = (labels: Record<string, string>, value: unknown) =>
  typeof value === "string" && value in labels ? value : "";

/** Every ledger account with its live balance; `psp.ledger.view`. */
export default async function LedgerAccountsPage({ searchParams }: PageProps<"/finance/accounts">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const params = await searchParams;
  const query: AccountsQuery = {
    ...defaultAccountsQuery(),
    accountType: known(ACCOUNT_TYPE_LABELS, params.type),
    ownerType: known(OWNER_TYPE_LABELS, params.owner),
    ownerRef: textParam(params.ref, 40)?.trim() ?? "",
  };
  const result = await (await financeReportsApi()).accounts(query);
  return (
    <>
      <PageHeading title="Ledger accounts" section="Finance" />
      <AccountsRegister
        initial={result.ok ? result.data : null}
        initialError={result.ok ? null : result.error}
        initialQuery={query}
      />
    </>
  );
}
