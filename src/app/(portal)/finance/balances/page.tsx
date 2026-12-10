import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { enumParam, idParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { BalancesRegister } from "@/features/finance/service/components/balances-register";
import {
  defaultBalancesQuery,
  isCurrencyCode,
  type BalancesQuery,
} from "@/features/finance/service/model";

/** Merchant balances per currency, live from the ledger; ledger or payout viewers, read-only. */
export default async function MerchantBalancesPage({
  searchParams,
}: PageProps<"/finance/balances">) {
  const session = await requireSession();
  if (!hasAnyPermission(session.grants, [PERMISSIONS.ledgerView, PERMISSIONS.payoutView]))
    notFound();
  const params = await searchParams;
  const currency = typeof params.currency === "string" ? params.currency : "";
  const query: BalancesQuery = {
    ...defaultBalancesQuery(),
    organisationId: String(idParam(params.organisation) ?? ""),
    currency: isCurrencyCode(currency) ? currency : "",
    status: enumParam(params.status, ["ACTIVE", "FROZEN", "CLOSED"] as const) ?? "",
  };
  const result = await (await financeReportsApi()).merchantBalances(query);
  return (
    <>
      <PageHeading title="Merchant balances" section="Finance" />
      <BalancesRegister
        initial={result.ok ? result.data : null}
        initialError={result.ok ? null : result.error}
        initialQuery={query}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
      />
    </>
  );
}
