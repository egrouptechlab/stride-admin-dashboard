import Link from "next/link";
import { notFound } from "next/navigation";
import { FilePenLine } from "lucide-react";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { buttonVariants } from "@/components/ui/button";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { NEW_ADJUSTMENT_HREF } from "@/features/finance/adjustments";
import { financeApi } from "@/features/finance/api";
import { EntryDetail } from "@/features/finance/components/entry-detail";
import { ReverseEntry } from "@/features/finance/components/reverse-entry";

/**
 * FIN-02: one ledger entry and its lines; `psp.ledger.view`. Global search's `LE-…` lands here.
 * FIN-06: Finance (`psp.ledger.adjust`) reverses it from here, once, when the BFF allows.
 */
export default async function LedgerEntryPage({ params }: PageProps<"/finance/entries/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const { id } = await params;
  const entryId = Number(id);
  if (!Number.isSafeInteger(entryId) || entryId < 1) notFound();
  const result = await financeApi.entry(entryId).then(
    (data) => ({ data }),
    () => ({ data: undefined })
  );
  if (result.data === null) notFound();
  return (
    <>
      <PageHeading
        title={`Ledger entry LE-${entryId}`}
        section="Finance"
        actions={
          result.data && hasPermission(session.grants, PERMISSIONS.ledgerAdjust) ? (
            <>
              <Link
                href={`${NEW_ADJUSTMENT_HREF}?corrects=${encodeURIComponent(`ledger_entry:${entryId}`)}`}
                className={buttonVariants({ variant: "outline" })}
              >
                <FilePenLine aria-hidden />
                Prepare adjustment
              </Link>
              {result.data.canReverse && <ReverseEntry entry={result.data} />}
            </>
          ) : undefined
        }
      />
      {result.data ? (
        <EntryDetail
          entry={result.data}
          reverseNote={
            hasPermission(session.grants, PERMISSIONS.ledgerAdjust) &&
            !result.data.canReverse &&
            !result.data.reversedByEntryId
              ? result.data.cannotReverseReason
              : null
          }
        />
      ) : (
        <AlertBanner tone="warning">
          The entry could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
