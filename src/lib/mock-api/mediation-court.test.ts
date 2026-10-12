/* eslint-disable @typescript-eslint/no-explicit-any -- loose envelope shapes in a contract test */
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createApiClient } from "@/lib/api/client";
import { MockApiTransport } from "@/lib/api/mock-transport";
import { handleMockRequest } from "@/lib/mock-api/handlers";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";

beforeEach(() => resetMockStore());
const client = createApiClient(new MockApiTransport(handleMockRequest));
const raw = (userId: number, request: Record<string, unknown>) =>
  client.request(
    { token: issueMockToken(userId), ...request } as never,
    { parse: (value: unknown) => value } as never
  ) as Promise<{ success: boolean; resultCode: number; data: any; message: string }>;

// Cynthia Chelimo (user 6): VAWG case officer; may edit and close cases and mediate.
const OFFICER = 6;
// Lilian Otieno (user 5): VAWG pillar lead; edits cases and mediation, cannot close cases.
const LEAD = 5;

const pillar = { path: "/pillars/vawg", routeTemplate: "/pillars/:pillar" };
const store = () => getMockStore();
const post = (table: string, body: Record<string, unknown>, userId = OFFICER) =>
  raw(userId, { method: "POST", ...pillar, query: { table }, body });
const patch = (table: string, id: number, body: Record<string, unknown>, userId = OFFICER) =>
  raw(userId, { method: "PATCH", ...pillar, query: { table, id }, body });
const get = (query: Record<string, unknown>, userId = OFFICER) =>
  raw(userId, { method: "GET", ...pillar, query });
const legalCase = (id: number) => store().legal_case.find((row) => row.id === id)!;
const mediation = (id: number) => store().mediation_case.find((row) => row.id === id)!;
/** Seeded: mediation 3 is open for survivor enrollment 7; legal case 2 is in court at mention. */
const OPEN_MEDIATION = 3;
const IN_COURT = 2;

const courtSession = (body: Record<string, unknown> = {}, userId = OFFICER) =>
  post(
    "court_session",
    {
      legal_case_id: IN_COURT,
      session_type: "hearing",
      session_date: "2026-10-20",
      outcome: "held",
      next_session_date: "2026-11-24",
      ...body,
    },
    userId
  );
const mediationSession = (body: Record<string, unknown> = {}, userId = OFFICER) =>
  post(
    "mediation_session",
    {
      mediation_case_id: OPEN_MEDIATION,
      session_date: "2026-10-16",
      outcome: "held",
      ...body,
    },
    userId
  );

describe("seeded history", () => {
  it("keeps every case's summary in step with its court sessions", () => {
    expect(legalCase(1)).toMatchObject({
      court_status: "in_hearing",
      next_court_date: "2026-10-03",
      mediation_attempted: true,
      mediation_outcome: "unresolved",
    });
    expect(legalCase(2)).toMatchObject({ court_status: "mention", next_court_date: "2026-10-20" });
    expect(legalCase(4)).toMatchObject({
      court_status: "judgment_delivered",
      ruling_date: "2026-06-10",
    });
    expect(mediation(1)).toMatchObject({ outcome: "escalated", escalated_to_legal_case_id: 1 });
  });
});

describe("court sessions", () => {
  it("numbers sessions per case and moves the case's status and next date", async () => {
    const logged = await courtSession();
    expect(logged.resultCode).toBe(201);
    expect(logged.data).toMatchObject({ session_no: 3, legal_case_id: IN_COURT });
    expect((await get({ table: "court_session", id: logged.data.id })).data).toMatchObject({
      case_number: "CRW-VAWG-0002",
    });
    expect(legalCase(IN_COURT)).toMatchObject({
      court_status: "in_hearing",
      next_court_date: "2026-11-24",
    });
    expect(store().audit_logs.at(-1)).toMatchObject({ entity_type: "legal_case" });
    expect(await courtSession({ session_no: 9 })).toMatchObject({ resultCode: 422 });
  });

  it("keeps the latest sitting by date when an earlier one is logged late", async () => {
    await courtSession({ session_date: "2026-11-24", next_session_date: "2026-12-15" });
    await courtSession({
      session_type: "mention",
      session_date: "2026-10-20",
      next_session_date: "2026-11-24",
    });
    expect(legalCase(IN_COURT)).toMatchObject({
      court_status: "in_hearing",
      next_court_date: "2026-12-15",
    });
  });

  it("recalculates the case when a session is corrected or removed", async () => {
    const id = (await courtSession()).data.id;
    expect(
      await patch("court_session", id, { session_type: "mention", next_session_date: null })
    ).toMatchObject({ resultCode: 200 });
    expect(legalCase(IN_COURT)).toMatchObject({ court_status: "mention", next_court_date: null });
    await patch("court_session", id, { is_deleted: true });
    expect(legalCase(IN_COURT)).toMatchObject({
      court_status: "mention",
      next_court_date: "2026-10-20",
    });
    // A removed session's number is not reused.
    expect((await courtSession()).data.session_no).toBe(4);
  });

  it("delivers judgment only from a judgment session, once", async () => {
    expect(await courtSession({ outcome: "judgment_delivered" })).toMatchObject({
      resultCode: 422,
      message: "Only a judgment session delivers a judgment",
    });
    const judged = await courtSession({
      session_type: "judgment",
      outcome: "judgment_delivered",
      next_session_date: null,
    });
    expect(judged.resultCode).toBe(201);
    expect(legalCase(IN_COURT)).toMatchObject({
      court_status: "judgment_delivered",
      ruling_date: "2026-10-20",
    });
    expect(await courtSession({ session_date: "2026-12-01" })).toMatchObject({
      resultCode: 422,
      message: "Judgment has already been delivered in this case",
    });
    // The judgment itself can still be corrected.
    expect(
      await patch("court_session", judged.data.id, { presiding_officer: "Hon. P. Mwangi" })
    ).toMatchObject({ resultCode: 200 });
  });

  it("needs a reason for an adjournment and a next date on or after the session", async () => {
    expect(await courtSession({ outcome: "adjourned" })).toMatchObject({
      resultCode: 422,
      message: "An adjourned session needs a reason",
    });
    expect(await courtSession({ adjournment_reason: "Accused absent" })).toMatchObject({
      resultCode: 422,
      message: "Only an adjourned session has an adjournment reason",
    });
    expect(await courtSession({ next_session_date: "2026-10-01" })).toMatchObject({
      resultCode: 422,
      message: "The next session cannot be before this one",
    });
    expect(
      await courtSession({ outcome: "adjourned", adjournment_reason: "Accused absent" })
    ).toMatchObject({ resultCode: 201 });
  });

  it("does not move a session to another case", async () => {
    const id = (await courtSession()).data.id;
    expect(await patch("court_session", id, { legal_case_id: 1 })).toMatchObject({
      resultCode: 422,
      message: "A session cannot move to another case",
    });
  });
});

describe("legal case summary and closing", () => {
  it("rejects client writes to the summary columns", async () => {
    for (const body of [
      { court_status: "in_hearing" },
      { next_court_date: "2026-12-01" },
      { ruling_date: "2026-12-01" },
      { mediation_attempted: true },
      { mediation_outcome: "resolved" },
    ])
      expect(await patch("legal_case", IN_COURT, body)).toMatchObject({ resultCode: 422 });
    // Re-sending the value on file is not a change.
    expect(await patch("legal_case", IN_COURT, { court_status: "mention" })).toMatchObject({
      resultCode: 200,
    });
  });

  it("opens at police investigation at most", async () => {
    const base = { enrollment_id: 9, case_type_id: 6, opened_date: "2026-10-01" };
    expect(await post("legal_case", { ...base, court_status: "in_hearing" })).toMatchObject({
      resultCode: 422,
    });
    expect(
      await post("legal_case", { ...base, court_status: "police_investigation" })
    ).toMatchObject({ resultCode: 201 });
  });

  it("closes only with the close permission and a date, and then takes no sessions", async () => {
    expect(
      await patch(
        "legal_case",
        IN_COURT,
        { court_status: "closed", closed_date: "2026-10-30" },
        LEAD
      )
    ).toMatchObject({ resultCode: 403 });
    expect(await patch("legal_case", IN_COURT, { court_status: "closed" })).toMatchObject({
      resultCode: 422,
      message: "Record the date the case closed",
    });
    expect(
      await patch("legal_case", IN_COURT, { court_status: "closed", closed_date: "2026-10-30" })
    ).toMatchObject({ resultCode: 200 });
    expect(await courtSession()).toMatchObject({
      resultCode: 422,
      message: "This legal case is closed",
    });
  });

  it("embeds court sessions and the escalated mediation's sessions in a case", async () => {
    const detail = await get({ table: "legal_case", id: 1, include: "court_sessions,mediation" });
    expect(detail.data.court_sessions.map((row: any) => row.session_no)).toEqual([1, 2, 3, 4]);
    expect(detail.data.mediation).toHaveLength(2);
    expect(detail.data).toMatchObject({
      court_session_count: 4,
      adjournment_count: 1,
      last_session_date: "2026-07-08",
      mediation_case_id: 1,
      mediation_case_number: "CRW-MED-0001",
    });
  });
});

describe("mediation", () => {
  it("opens without an outcome and names the survivor and dispute type", async () => {
    expect(
      await post("mediation_case", {
        enrollment_id: 9,
        case_type_id: 1,
        opened_date: "2026-10-01",
        outcome: "resolved",
      })
    ).toMatchObject({ resultCode: 422, message: "A mediation opens without an outcome" });
    const opened = await post("mediation_case", {
      enrollment_id: 9,
      case_type_id: 1,
      opened_date: "2026-10-01",
      mediator: "Chief J. Mutua",
    });
    expect(opened.resultCode).toBe(201);
    const read = await get({ table: "mediation_case", id: opened.data.id });
    expect(read.data).toMatchObject({
      case_number: `CRW-MED-000${opened.data.id}`,
      participant_name: expect.any(String),
      case_type_name: "Custody & maintenance",
      session_count: 0,
    });
  });

  it("numbers sessions per mediation and shows the next session date", async () => {
    const logged = await mediationSession({ next_session_date: "2026-10-30" });
    expect(logged.data).toMatchObject({ session_no: 2, mediation_case_id: OPEN_MEDIATION });
    const read = await get({ table: "mediation_case", id: OPEN_MEDIATION, include: "sessions" });
    expect(read.data).toMatchObject({
      session_count: 2,
      last_session_date: "2026-10-16",
      next_session_date: "2026-10-30",
    });
    expect(read.data.sessions.map((row: any) => row.session_no)).toEqual([1, 2]);
  });

  it("closes as resolved only with agreement terms, then takes no more sessions", async () => {
    expect(
      await patch("mediation_case", OPEN_MEDIATION, {
        outcome: "resolved",
        closed_date: "2026-10-16",
      })
    ).toMatchObject({ resultCode: 422, message: "Record the agreement the parties reached" });
    expect(
      await patch("mediation_case", OPEN_MEDIATION, {
        outcome: "withdrawn",
        closed_date: "2026-10-16",
        agreement_terms: "Something",
      })
    ).toMatchObject({ resultCode: 422, message: "Only a resolved mediation has agreement terms" });
    expect(await patch("mediation_case", OPEN_MEDIATION, { outcome: "unresolved" })).toMatchObject({
      resultCode: 422,
      message: "Closing a mediation needs both the outcome and the date",
    });
    expect(
      await patch("mediation_case", OPEN_MEDIATION, {
        outcome: "resolved",
        closed_date: "2026-10-16",
        agreement_terms: "Uncontested divorce; shared custody.",
      })
    ).toMatchObject({ resultCode: 200 });
    expect(await mediationSession()).toMatchObject({
      resultCode: 422,
      message: "This mediation is closed",
    });
    expect(
      await patch("mediation_case", OPEN_MEDIATION, { mediator: "Someone else" })
    ).toMatchObject({ resultCode: 422, message: "This mediation is closed" });
  });

  it("escalates only by opening a legal case from it", async () => {
    expect(
      await patch("mediation_case", OPEN_MEDIATION, {
        outcome: "escalated",
        closed_date: "2026-10-16",
      })
    ).toMatchObject({ resultCode: 422 });
    const base = { enrollment_id: 7, case_type_id: 7, opened_date: "2026-10-20" };
    expect(
      await post("legal_case", { ...base, enrollment_id: 9, escalated_from_mediation_case_id: 3 })
    ).toMatchObject({ resultCode: 422, message: "The legal case must be for the same survivor" });
    expect(
      await post("legal_case", {
        ...base,
        opened_date: "2026-09-01",
        escalated_from_mediation_case_id: 3,
      })
    ).toMatchObject({ resultCode: 422 });
    const opened = await post("legal_case", { ...base, escalated_from_mediation_case_id: 3 });
    expect(opened.resultCode).toBe(201);
    expect(mediation(OPEN_MEDIATION)).toMatchObject({
      outcome: "escalated",
      closed_date: "2026-10-20",
      escalated_to_legal_case_id: opened.data.id,
    });
    expect(legalCase(opened.data.id)).toMatchObject({
      mediation_attempted: true,
      mediation_outcome: "unresolved",
    });
    expect(
      await post("legal_case", { ...base, escalated_from_mediation_case_id: 3 })
    ).toMatchObject({ resultCode: 422, message: "This mediation is already closed" });
  });

  it("is gated by its own permissions", async () => {
    const roleId = store().role.find((row) => row.code === "PILLAR_LEAD")!.id;
    const codes = new Set(["MEDIATION_VIEW", "MEDIATION_EDIT"]);
    const mediationIds = store()
      .permission.filter((row) => codes.has(row.code))
      .map((row) => row.id);
    store().role_permission = store().role_permission.filter(
      (row) => !(row.role_id === roleId && mediationIds.includes(row.permission_id))
    );
    expect(await mediationSession({}, LEAD)).toMatchObject({ resultCode: 403 });
    expect(await get({ table: "mediation_case" }, LEAD)).toMatchObject({ resultCode: 403 });
    expect(
      await post(
        "legal_case",
        {
          enrollment_id: 7,
          case_type_id: 7,
          opened_date: "2026-10-20",
          escalated_from_mediation_case_id: 3,
        },
        LEAD
      )
    ).toMatchObject({ resultCode: 403, message: "You cannot escalate mediations" });
    // Court sessions still work, and the case shows no mediation sessions.
    expect((await courtSession({}, LEAD)).resultCode).toBe(201);
    const detail = await get({ table: "legal_case", id: 1, include: "mediation" }, LEAD);
    expect(detail.data.mediation).toEqual([]);
  });
});

describe("VAWG form options and cards", () => {
  it("offers survivors and routed case types to the mediation form", async () => {
    const options = await raw(OFFICER, {
      method: "GET",
      path: "/pillars/vawg/form-options",
      routeTemplate: "/pillars/:pillar/form-options",
      query: { form: "mediation" },
    });
    expect(options.data.case_types).toContainEqual({
      id: 1,
      name: "Custody & maintenance",
      route: "mediation_adr_first",
    });
    expect(options.data.survivors.length).toBeGreaterThan(0);
  });

  it("counts open mediations on the pillar cards", async () => {
    const summary = await raw(OFFICER, {
      method: "GET",
      path: "/pillars/vawg/summary",
      routeTemplate: "/pillars/:pillar/summary",
      query: {},
    });
    expect(summary.data.cards.vawg).toMatchObject({ open_mediations: 1 });
  });
});
