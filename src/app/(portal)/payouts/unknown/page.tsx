import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutLookupApi } from "@/features/payouts/service/api";
import { UnknownPayouts } from "@/features/payouts/service/components/unknown-payouts";

const SIZES = [10, 15, 25, 30, 50, 100];

/** Payouts with an UNKNOWN provider outcome, across merchants (`GET /ops/payouts/unknown`). */
export default async function UnknownPayoutsPage({ searchParams }: PageProps<"/payouts/unknown">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const params = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const page = Math.max(1, Number(one(params.page)) || 1);
  const asked = Number(one(params.size));
  const size = SIZES.includes(asked) ? asked : 25;
  const result = await (await payoutLookupApi()).unknown(page, size);
  return (
    <>
      <PageHeading
        title="Unknown outcomes"
        section="Payouts"
        description="Payouts the provider never confirmed or refused, oldest first"
      />
      <UnknownPayouts
        page={result.ok ? result.data : null}
        error={result.ok ? null : result.error}
        size={size}
      />
    </>
  );
}
