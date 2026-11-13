import { requireSession } from "@/lib/auth/session-server";
import { PortalShell } from "@/components/portal/portal-shell";
import { financeApi } from "@/features/finance/api";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  // The ledger light (FIN-03) for every signed-in staff member; hidden when it can't be read.
  const ledger = await financeApi.health().catch(() => null);
  return (
    <PortalShell session={session} ledger={ledger}>
      {children}
    </PortalShell>
  );
}
