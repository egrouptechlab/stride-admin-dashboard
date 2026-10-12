import type { LegalCase, MockStore } from "@/types/db";

// How a VAWG legal case's summary columns follow from its court sessions and the
// mediation it escalated from. Kept free of other mock-api imports so the seed can use it.

const live = (row: { is_deleted: boolean }) => !row.is_deleted;

/** The court status a court session leaves its case in. */
function statusAfter(session: { session_type: string; outcome: string }) {
  if (session.session_type === "plea") return "plea_taken";
  if (session.session_type === "mention") return "mention";
  if (session.session_type === "judgment" && session.outcome === "judgment_delivered")
    return "judgment_delivered";
  return "in_hearing";
}

/**
 * A legal case's summary as its sessions say it should be. The latest live court
 * session (by date, then number) sets the status and next date; a closed case stays
 * closed; a case without court sessions keeps what it has. A mediation that escalated
 * into the case marks mediation as attempted and unresolved.
 */
export function caseSummary(store: MockStore, legalCase: LegalCase): Partial<LegalCase> {
  const sessions = store.court_session
    .filter((row) => live(row) && row.legal_case_id === legalCase.id)
    .sort((a, b) => a.session_date.localeCompare(b.session_date) || a.session_no - b.session_no);
  const latest = sessions.at(-1);
  const summary: Partial<LegalCase> = {};
  if (latest) {
    if (legalCase.court_status !== "closed") summary.court_status = statusAfter(latest);
    summary.next_court_date = latest.next_session_date;
    summary.ruling_date =
      sessions.find((row) => row.outcome === "judgment_delivered")?.session_date ?? null;
  }
  const escalated = store.mediation_case.some(
    (row) => live(row) && row.escalated_to_legal_case_id === legalCase.id
  );
  if (escalated) {
    summary.mediation_attempted = true;
    summary.mediation_outcome = "unresolved";
  }
  return summary;
}
