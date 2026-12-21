import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { dayParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { WalletSummaryRegister } from "@/features/finance/service/components/wallet-summary-register";
import { defaultWalletSummaryQuery, periodProblem } from "@/features/finance/service/model";

/** Each department wallet's budget now and its movements in a period, live from the ledger service. The last 30 EAT days unless the URL names a period. */
export default async function WalletSummaryPage({
  searchParams,
}: PageProps<"/finance/wallet-summary">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const params = await searchParams;
  const defaults = defaultWalletSummaryQuery(eatToday());
  const asked = {
    fromDay: dayParam(params.from) ?? defaults.fromDay,
    toDay: dayParam(params.to) ?? defaults.toDay,
  };
  const query = {
    ...defaults,
    ...(periodProblem(asked) ? {} : asked),
  };
  const result = await (await financeReportsApi()).walletSummary(query);
  return (
    <>
      <PageHeading title="Wallet summary" section="Finance" />
      <WalletSummaryRegister
        initial={result.ok ? result.data : null}
        initialError={result.ok ? null : result.error}
        initialQuery={query}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
      />
    </>
  );
}
