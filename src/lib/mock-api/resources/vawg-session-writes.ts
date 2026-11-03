import { auditWrite } from "../audit";
import { type ResourceContext } from "../context";
import { allowed, envelope, type Row } from "../core";
import type { ApiEnvelope } from "@/types/api";
import type { LegalCase, MockStore } from "@/types/db";
import { caseSummary } from "../vawg-cases";

// VAWG's mediation and court tracks: a mediation case with its numbered sessions, and a
// legal case's numbered court sessions. A legal case's court status, next court date,
// ruling date and mediation summary are kept up to date from those sessions here;
// clients never write them.

type Envelope = ApiEnvelope<unknown>;
const invalid = (message: string) => envelope(422, null, message);
const live = (row: { is_deleted: boolean }) => !row.is_deleted;

/** Legal case columns the server maintains from sessions. */
const SUMMARY_COLUMNS = [
  "court_status",
  "next_court_date",
  "ruling_date",
  "mediation_attempted",
  "mediation_outcome",
] as const;

/** The next session number within a mediation or legal case, counting removed sessions too. */
export function nextCaseSessionNo(
  store: MockStore,
  table: "mediation_session" | "court_session",
  parentId: unknown
) {
  const rows =
    table === "mediation_session"
      ? store.mediation_session.filter((row) => row.mediation_case_id === parentId)
      : store.court_session.filter((row) => row.legal_case_id === parentId);
  return Math.max(0, ...rows.map((row) => row.session_no)) + 1;
}

/** Applies a case's recalculated summary, auditing the change when anything moved. */
function refreshCase(ctx: ResourceContext, legalCaseId: unknown, now: string) {
  const { store, request, userId } = ctx;
  const legalCase = store.legal_case.find((row) => row.id === legalCaseId);
  if (!legalCase) return;
  const summary = caseSummary(store, legalCase);
  const changed = Object.entries(summary).some(
    ([key, value]) => legalCase[key as keyof LegalCase] !== value
  );
  if (!changed) return;
  const before = structuredClone(legalCase) as unknown as Row;
  Object.assign(legalCase, summary, { updated_at: now });
  auditWrite(store, request, userId, "legal_case", before, legalCase as unknown as Row);
}

/**
 * Body rules checked before the row is built: the server numbers sessions, a session
 * stays with its case, a legal case's summary is not client-written, and mediation
 * escalates only by opening a legal case.
 */
export function checkVawgBody(ctx: ResourceContext, body: Row): Envelope | undefined {
  const { table, existing, request, grants, store } = ctx;
  if (table === "mediation_session" || table === "court_session") {
    if ("session_no" in body && body.session_no !== existing?.session_no)
      return invalid("Session numbers are assigned by the system");
    const parent = table === "mediation_session" ? "mediation_case_id" : "legal_case_id";
    if (existing && parent in body && body[parent] !== existing[parent])
      return invalid("A session cannot move to another case");
  }
  if (table === "mediation_case") {
    if ("escalated_to_legal_case_id" in body || body.outcome === "escalated")
      return invalid("Escalate a mediation by opening a legal case from it");
    if (request.method === "POST" && ("outcome" in body || "closed_date" in body))
      return invalid("A mediation opens without an outcome");
    if (existing && "enrollment_id" in body && body.enrollment_id !== existing.enrollment_id)
      return invalid("A mediation cannot move to another survivor");
  }
  if (table === "legal_case") {
    const closing = body.court_status === "closed" && existing?.court_status !== "closed";
    const opening =
      request.method === "POST" &&
      (body.court_status === undefined ||
        body.court_status === null ||
        body.court_status === "police_investigation");
    for (const key of SUMMARY_COLUMNS) {
      if (!(key in body)) continue;
      if (key === "court_status" && (opening || closing)) continue;
      if (existing && body[key] === existing[key]) continue;
      return invalid("Court status, dates and mediation follow the logged sessions");
    }
    if (closing) {
      if (!existing) return invalid("Open the case before closing it");
      if (!allowed(store, grants, "RECORD_WRITE", "legal_case", existing))
        return envelope(403, null, "You cannot close legal cases");
      if (!body.closed_date) return invalid("Record the date the case closed");
    }
  }
  return undefined;
}

/** The date-and-reason rules every session shares. */
function checkSessionDates(next: Row): Envelope | undefined {
  if (next.outcome === "adjourned" && !String(next.adjournment_reason ?? "").trim())
    return invalid("An adjourned session needs a reason");
  if (next.outcome !== "adjourned" && next.adjournment_reason)
    return invalid("Only an adjourned session has an adjournment reason");
  if (next.next_session_date && String(next.next_session_date) < String(next.session_date))
    return invalid("The next session cannot be before this one");
  return undefined;
}

/** Business rules on the row about to be stored for the mediation and court tables. */
export function checkVawgWrite(
  ctx: ResourceContext,
  next: Row,
  existing: Row | undefined
): Envelope | undefined {
  const { table, store } = ctx;
  if (table === "mediation_session") {
    const mediation = store.mediation_case.find(
      (row) => live(row) && row.id === next.mediation_case_id
    );
    if (!mediation) return invalid("Choose an open mediation");
    if (mediation.closed_date) return invalid("This mediation is closed");
    return checkSessionDates(next);
  }
  if (table === "court_session") {
    const legalCase = store.legal_case.find((row) => live(row) && row.id === next.legal_case_id);
    if (!legalCase) return invalid("Choose an open legal case");
    if (legalCase.closed_date || legalCase.court_status === "closed")
      return invalid("This legal case is closed");
    if (next.outcome === "judgment_delivered" && next.session_type !== "judgment")
      return invalid("Only a judgment session delivers a judgment");
    const judged = store.court_session.some(
      (row) =>
        live(row) &&
        row.id !== next.id &&
        row.legal_case_id === legalCase.id &&
        row.outcome === "judgment_delivered"
    );
    if (judged && !existing) return invalid("Judgment has already been delivered in this case");
    return checkSessionDates(next);
  }
  if (table === "mediation_case") {
    if (existing?.closed_date) return invalid("This mediation is closed");
    if ((next.outcome === null) !== (next.closed_date === null))
      return invalid("Closing a mediation needs both the outcome and the date");
    if (next.closed_date && String(next.closed_date) < String(next.opened_date))
      return invalid("A mediation cannot close before it opened");
    if (next.outcome === "resolved" && !String(next.agreement_terms ?? "").trim())
      return invalid("Record the agreement the parties reached");
    if (next.outcome !== "resolved" && next.agreement_terms)
      return invalid("Only a resolved mediation has agreement terms");
  }
  return undefined;
}

/** Server-set values for a new session: its number within the case. */
export function vawgCreationDefaults(ctx: ResourceContext, body: Row): Row {
  if (ctx.table === "mediation_session")
    return {
      ...body,
      session_no: nextCaseSessionNo(ctx.store, "mediation_session", body.mediation_case_id),
    };
  if (ctx.table === "court_session")
    return {
      ...body,
      session_no: nextCaseSessionNo(ctx.store, "court_session", body.legal_case_id),
    };
  return body;
}

/**
 * `escalated_from_mediation_case_id` on a new legal case: the open mediation it continues.
 * It is taken off the body (it is not a column); the mediation, or an error.
 */
export function takeEscalation(
  ctx: ResourceContext,
  body: Row
): { body: Row; mediationId: number | null } | { error: Envelope } {
  const key = "escalated_from_mediation_case_id";
  if (!(key in body)) return { body, mediationId: null };
  const { [key]: mediationId, ...rest } = body;
  if (ctx.table !== "legal_case" || ctx.request.method !== "POST") return { error: envelope(422) };
  const { store, grants } = ctx;
  const mediation = store.mediation_case.find((row) => live(row) && row.id === mediationId);
  if (!mediation) return { error: invalid("Choose an open mediation to escalate") };
  if (!allowed(store, grants, "RECORD_UPDATE", "mediation_case", mediation as unknown as Row))
    return { error: envelope(403, null, "You cannot escalate mediations") };
  if (mediation.closed_date) return { error: invalid("This mediation is already closed") };
  if (mediation.enrollment_id !== rest.enrollment_id)
    return { error: invalid("The legal case must be for the same survivor") };
  if (typeof rest.opened_date === "string" && rest.opened_date < mediation.opened_date)
    return { error: invalid("The legal case cannot open before the mediation") };
  return { body: rest, mediationId: mediation.id };
}

/**
 * After a write: an escalated mediation closes into the new legal case, and any change to
 * court sessions or an escalation refreshes the legal case's summary.
 */
export function vawgSideEffects(
  ctx: ResourceContext,
  next: Row,
  now: string,
  mediationId: number | null
) {
  const { table, store, request, userId } = ctx;
  if (table === "legal_case" && mediationId !== null) {
    const mediation = store.mediation_case.find((row) => row.id === mediationId);
    if (mediation) {
      const before = structuredClone(mediation) as unknown as Row;
      Object.assign(mediation, {
        outcome: "escalated",
        closed_date: next.opened_date,
        escalated_to_legal_case_id: next.id,
        updated_at: now,
      });
      auditWrite(store, request, userId, "mediation_case", before, mediation as unknown as Row);
    }
    refreshCase(ctx, next.id, now);
  }
  if (table === "court_session") refreshCase(ctx, next.legal_case_id, now);
}
