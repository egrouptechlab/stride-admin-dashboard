import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { ReferenceData } from "@/features/reference/components/reference-data";
import { merchantsApi } from "@/features/merchants/api";
import { identityMode } from "@/lib/api/identity-routes";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";

/**
 * Administration → Reference data: identity's countries and currencies, delivered to Collection,
 * Payout and Finance. Only with identity-service connected and its `REFERENCE_SYNC` permission.
 */
export default async function ReferenceDataPage() {
  const session = await requireSession();
  if (!identityMode() || !hasPermission(session.grants, PERMISSIONS.referenceSync)) notFound();
  // identity lists its countries with the merchant capture options; it has no currency list yet.
  const countries = await merchantsApi
    .options()
    .then((options) => ({ items: options.countries, error: null }))
    .catch((error: unknown) => ({
      items: [],
      error: error instanceof Error && error.message ? error.message : "Refresh to try again.",
    }));
  return (
    <>
      <PageHeading
        title="Reference data"
        section="Administration"
        description="Countries and currencies owned by identity, delivered to the payment services"
      />
      <ReferenceData countries={countries.items} countriesError={countries.error} />
    </>
  );
}
