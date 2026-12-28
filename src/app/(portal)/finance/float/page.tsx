import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { financeReportsApi } from "@/features/finance/service/api";
import { ReportProblem } from "@/features/finance/service/components/cells";
import { FloatView } from "@/features/finance/service/components/float-view";

/** Money held at providers beside what they last reported, live; `backoffice.ledger.view`. Whoever holds `backoffice.float.fund` can also record deposits and withdrawals. */
export default async function FloatPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const result = await (await financeReportsApi()).float();
  return (
    <>
      <PageHeading title="Float" section="Finance" />
      {result.ok ? (
        <FloatView
          data={result.data}
          canRecord={hasPermission(session.grants, PERMISSIONS.floatFund)}
        />
      ) : (
        <ReportProblem error={result.error} />
      )}
    </>
  );
}
