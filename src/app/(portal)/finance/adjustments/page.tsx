import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { enumParam } from "@/lib/url-params";
import type { AdjustmentQuery, EntryQuery } from "@/features/finance/adjustments";
import {
  loadAdjustmentsPageAction,
  loadReversalsPageAction,
} from "@/features/finance/adjustment-actions";
import {
  AdjustmentsRegister,
  NewAdjustmentButton,
  ReversalsRegister,
} from "@/features/finance/components/adjustments-register";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

const VIEWS = {
  posted: "POSTED",
  rejected: "REJECTED",
  reversals: "REVERSALS",
} as const;

/**
 * FIN-06: adjustments waiting for a second person, posted or rejected, and the reversals posted.
 * Ledger viewers read; Finance (`backoffice.ledger.adjust`) prepares and decides.
 */
export default async function AdjustmentsPage({ searchParams }: PageProps<"/finance/adjustments">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const params = await searchParams;
  const key = enumParam(params.view, ["posted", "rejected", "reversals"] as const);
  const view = key ? VIEWS[key] : "PENDING_APPROVAL";
  const actions = hasPermission(session.grants, PERMISSIONS.ledgerAdjust) ? (
    <NewAdjustmentButton />
  ) : undefined;
  const canExport = hasPermission(session.grants, PERMISSIONS.reportView);
  const failed = (
    <AlertBanner tone="warning">
      Adjustments could not be loaded. Refresh the page to try again.
    </AlertBanner>
  );

  if (view === "REVERSALS") {
    const initialQuery: EntryQuery = { page: 1, pageSize: DEFAULT_PAGE_SIZE };
    const [page, counts] = await Promise.all([
      loadReversalsPageAction(initialQuery).then((result) => result.data),
      loadAdjustmentsPageAction({ page: 1, pageSize: 1 }).then((result) => result.data),
    ]);
    return (
      <>
        <PageHeading title="Adjustments and reversals" section="Finance" actions={actions} />
        {page ? (
          <ReversalsRegister
            initial={page}
            initialQuery={initialQuery}
            totals={counts?.totals ?? {}}
            canExport={canExport}
          />
        ) : (
          failed
        )}
      </>
    );
  }

  const initialQuery: AdjustmentQuery = { page: 1, pageSize: DEFAULT_PAGE_SIZE, status: view };
  const page = (await loadAdjustmentsPageAction(initialQuery)).data;
  return (
    <>
      <PageHeading title="Adjustments and reversals" section="Finance" actions={actions} />
      {page ? (
        <AdjustmentsRegister
          key={view}
          initial={page}
          initialQuery={initialQuery}
          canExport={canExport}
        />
      ) : (
        failed
      )}
    </>
  );
}
