import { requireSession } from "@/lib/auth/session-server";
import { PortalShell } from "@/components/portal/portal-shell";
import { ledgerHealth } from "@/features/finance/service/health";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  // The ledger light for staff only (their codes are `backoffice.*`), live; hidden when it can't
  // be read. It is the platform's whole ledger, so a merchant's user never gets it.
  const staff = session.grants.some((grant) => grant.permissionCode.startsWith("backoffice."));
  const ledger = staff ? await ledgerHealth() : null;
  return (
    <PortalShell session={session} ledger={ledger}>
      {children}
    </PortalShell>
  );
}
