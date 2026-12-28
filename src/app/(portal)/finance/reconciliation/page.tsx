import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { enumParam, idParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { FindingsRegister } from "@/features/finance/service/components/findings-register";
import {
  defaultFindingsQuery,
  FINDING_STATUSES,
  RULE_LABELS,
  type FindingsQuery,
} from "@/features/finance/service/model";

/**
 * Where providers' balances and the ledger disagree, live from finance-service's
 * reconciliation; `backoffice.ledger.view`. The float position names each finding's account.
 */
export default async function ReconciliationPage({
  searchParams,
}: PageProps<"/finance/reconciliation">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const params = await searchParams;
  const rule = typeof params.rule === "string" && params.rule in RULE_LABELS ? params.rule : "";
  const query: FindingsQuery = {
    ...defaultFindingsQuery(),
    status: enumParam(params.status, FINDING_STATUSES) ?? "OPEN",
    rule,
    accountId: String(idParam(params.account) ?? ""),
  };
  const api = await financeReportsApi();
  const [findings, float] = await Promise.all([api.findings(query), api.float()]);
  return (
    <>
      <PageHeading title="Reconciliation" section="Finance" />
      <FindingsRegister
        initial={findings.ok ? findings.data : null}
        initialError={findings.ok ? null : findings.error}
        initialQuery={query}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
        accounts={
          float.ok
            ? [...float.data.floatAccounts, ...float.data.clearingAccounts].map(({ account }) => ({
                accountId: account.accountId,
                accountName: account.accountName,
                accountType: account.accountType,
                currency: account.currency,
              }))
            : null
        }
      />
    </>
  );
}
