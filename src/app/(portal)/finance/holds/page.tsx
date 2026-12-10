import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { enumParam, idParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { HoldsRegister } from "@/features/finance/service/components/holds-register";
import {
  defaultHoldsQuery,
  FORWARD_LOOKS,
  HOLD_KIND_LABELS,
  HOLD_STATUSES,
  isCurrencyCode,
  type HoldsQuery,
} from "@/features/finance/service/model";

const known = (labels: Record<string, unknown>, value: unknown) =>
  typeof value === "string" && value in labels ? value : "";

/** Holds on money for payouts and refunds in flight, live; ledger or payout viewers, read-only. */
export default async function HoldsPage({ searchParams }: PageProps<"/finance/holds">) {
  const session = await requireSession();
  if (!hasAnyPermission(session.grants, [PERMISSIONS.ledgerView, PERMISSIONS.payoutView]))
    notFound();
  const params = await searchParams;
  const currency = typeof params.currency === "string" ? params.currency : "";
  const query: HoldsQuery = {
    ...defaultHoldsQuery(),
    status: enumParam(params.status, HOLD_STATUSES) ?? "ACTIVE",
    holdKind: known(HOLD_KIND_LABELS, params.kind),
    forwardStatus: known(FORWARD_LOOKS, params.forward),
    organisationId: String(idParam(params.organisation) ?? ""),
    currency: isCurrencyCode(currency) ? currency : "",
  };
  const result = await (await financeReportsApi()).holds(query);
  return (
    <>
      <PageHeading title="Holds" section="Finance" />
      <HoldsRegister
        initial={result.ok ? result.data : null}
        initialError={result.ok ? null : result.error}
        initialQuery={query}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
      />
    </>
  );
}
