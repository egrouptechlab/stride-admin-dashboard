import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { dayParam, textParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { WalletPaymentsRegister } from "@/features/finance/service/components/wallet-payments-register";
import { defaultWalletPaymentsQuery, periodProblem } from "@/features/finance/service/model";

/** Payments proposed from department wallets in a period, live from the ledger service. The last 30 EAT days unless the URL names a period. */
export default async function WalletPaymentsPage({
  searchParams,
}: PageProps<"/finance/wallet-payments">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const params = await searchParams;
  const defaults = defaultWalletPaymentsQuery(eatToday());
  const asked = {
    fromDay: dayParam(params.from) ?? defaults.fromDay,
    toDay: dayParam(params.to) ?? defaults.toDay,
  };
  const query = {
    ...defaults,
    ...(periodProblem(asked) ? {} : asked),
    walletId: textParam(params.wallet, 64)?.trim() ?? "",
  };
  const result = await (await financeReportsApi()).walletPayments(query);
  return (
    <>
      <PageHeading title="Wallet payments" section="Finance" />
      <WalletPaymentsRegister
        initial={result.ok ? result.data : null}
        initialError={result.ok ? null : result.error}
        initialQuery={query}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
      />
    </>
  );
}
