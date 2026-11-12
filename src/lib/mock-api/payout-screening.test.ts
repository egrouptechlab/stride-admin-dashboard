import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";

// `/payouts/screening` (contract → Screening review, PAY-05).

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);
const APPROVER = "joseph.mwangi";
const SECOND_APPROVER = "lucy.chebet";

type Item = Record<string, unknown> & {
  id: number;
  screening_type: string;
  result: string;
  checked_at: string;
  can_review: boolean;
  cannot_review_reason: string | null;
  other_open: number;
  payout: Record<string, unknown> & { client_reference: string };
};
type Page = { items: Item[]; totals: { OPEN: number; CLOSED: number } };

const list = async (query: Record<string, string | number> = {}, as = APPROVER) =>
  (await handleMockRequest({
    method: "GET",
    path: "/payouts/screening",
    routeTemplate: "/payouts/screening",
    query,
    correlationId: "screening-test",
    token: tokenFor(as),
  })) as { resultCode: number; data: Page };
const open = async (as = APPROVER) => (await list({ pageSize: 100 }, as)).data.items;
const find = async (reference: string, type: string, as = APPROVER, state = "OPEN") =>
  (await list({ pageSize: 100, state }, as)).data.items.find(
    (row) => row.payout.client_reference === reference && row.screening_type === type
  )!;

const review = (id: number, as: string, body: Record<string, unknown>, key = crypto.randomUUID()) =>
  handleMockRequest({
    method: "POST",
    path: `/payouts/screening/${id}/review`,
    routeTemplate: "/payouts/screening/:id/review",
    correlationId: "screening-test",
    token: tokenFor(as),
    idempotencyKey: key,
    body,
  });
const payout = (reference: string) =>
  getMockStore().payout.find((row) => row.client_reference === reference)!;

beforeEach(() => resetMockStore());

describe("GET /payouts/screening", () => {
  it("needs psp.payout.view", async () => {
    expect((await list({}, "brian.otieno")).resultCode).toBe(403);
    expect((await list({}, "faith.njeri")).resultCode).toBe(200);
  });

  it("lists open HIT and REVIEW results, oldest first, and closed ones on their own tab", async () => {
    const items = await open();
    expect(items.every((row) => ["HIT", "REVIEW"].includes(row.result))).toBe(true);
    expect(items.map((row) => `${row.payout.client_reference}:${row.screening_type}`)).toEqual(
      expect.arrayContaining([
        "MM-SUP-0101:PEP",
        "ACME-API-99120:FRAUD_RULES",
        "ACME-STAFF-0518:SANCTIONS",
        "ACME-STAFF-0518:PEP",
      ])
    );
    const checked = items.map((row) => row.checked_at);
    expect(checked).toEqual([...checked].sort());
    const closed = (await list({ state: "CLOSED", pageSize: 100 })).data;
    expect(closed.items.every((row) => row.review_outcome !== null)).toBe(true);
    expect(closed.items.map((row) => row.review_outcome)).toEqual(
      expect.arrayContaining(["CONFIRMED_HIT", "FALSE_POSITIVE"])
    );
    expect(closed.totals).toEqual({ OPEN: items.length, CLOSED: closed.items.length });
    expect(
      (await list({ screening_type: "PEP", pageSize: 100 })).data.items.every(
        (row) => row.screening_type === "PEP"
      )
    ).toBe(true);
  });

  it("counts the payout's other open results, and says who may close each", async () => {
    const sanctions = await find("ACME-STAFF-0518", "SANCTIONS");
    expect(sanctions.other_open).toBe(1);
    expect(sanctions).toMatchObject({
      can_review: false,
      cannot_review_reason: "You made this payout",
    });
    expect((await find("ACME-STAFF-0518", "SANCTIONS", SECOND_APPROVER)).can_review).toBe(true);
    expect((await find("MM-SUP-0101", "PEP", "mercy.wambui")).can_review).toBe(false);
    expect((await find("ACME-TILL-5521", "PEP", APPROVER, "CLOSED")).can_review).toBe(false);
  });
});

describe("POST /payouts/screening/:id/review", () => {
  it("needs psp.screening.review, never the maker, and a note", async () => {
    const pep = await find("MM-SUP-0101", "PEP");
    expect(
      (await review(pep.id, "mercy.wambui", { outcome: "FALSE_POSITIVE", note: "Not the PEP" }))
        .resultCode
    ).toBe(403);
    const own = await find("ACME-STAFF-0518", "SANCTIONS");
    expect(
      await review(own.id, APPROVER, { outcome: "FALSE_POSITIVE", note: "Different entity" })
    ).toMatchObject({
      resultCode: 403,
      errorCode: "FOUR_EYES",
    });
    const noNote = await review(pep.id, APPROVER, { outcome: "FALSE_POSITIVE", note: " " });
    expect(noNote).toMatchObject({ resultCode: 422, errorCode: "NOTE_REQUIRED" });
    expect(noNote.errors?.[0]).toMatchObject({ field: "note" });
  });

  it("closes a false positive: the payout carries on and its approval can go ahead", async () => {
    const pep = await find("MM-SUP-0101", "PEP");
    const reply = await review(pep.id, APPROVER, {
      outcome: "FALSE_POSITIVE",
      note: "Kenya Power is a utility, not the listed person",
    });
    expect(reply.resultCode).toBe(200);
    const row = getMockStore().payout_screening.find((candidate) => candidate.id === pep.id)!;
    expect(row).toMatchObject({ review_outcome: "FALSE_POSITIVE", reviewed_by_principal_id: 9 });
    expect(payout("MM-SUP-0101").status).toBe("PENDING_APPROVAL");
    expect(getMockStore().audit_log.at(-1)).toMatchObject({
      action: "SCREENING_CLEARED",
      new_values: expect.objectContaining({
        note: "Kenya Power is a utility, not the listed person",
      }),
    });
    expect(
      await review(pep.id, APPROVER, { outcome: "FALSE_POSITIVE", note: "Again" })
    ).toMatchObject({
      resultCode: 409,
      errorCode: "ALREADY_REVIEWED",
    });
  });

  it("confirms a hit: the payout is cancelled and its hold released; its other results can't be closed", async () => {
    const sanctions = await find("ACME-STAFF-0518", "SANCTIONS", SECOND_APPROVER);
    const reply = await review(sanctions.id, SECOND_APPROVER, {
      outcome: "CONFIRMED_HIT",
      note: "Matches the sanctions list entry",
    });
    expect(reply.resultCode).toBe(200);
    const row = payout("ACME-STAFF-0518");
    expect(row.status).toBe("CANCELLED");
    expect(
      getMockStore().ledger_hold.find((hold) => hold.hold_reference === `payout:${row.id}`)?.status
    ).toBe("RELEASED");
    const pep = getMockStore().payout_screening.find(
      (candidate) => candidate.payout_id === row.id && candidate.screening_type === "PEP"
    )!;
    expect(
      await review(pep.id, SECOND_APPROVER, { outcome: "FALSE_POSITIVE", note: "Moot" })
    ).toMatchObject({
      resultCode: 409,
      errorCode: "PAYOUT_ENDED",
    });
  });

  it("replays a retried review instead of reviewing twice", async () => {
    const fraud = await find("ACME-API-99120", "FRAUD_RULES");
    const key = crypto.randomUUID();
    const body = { outcome: "FALSE_POSITIVE", note: "Known regular supplier" };
    const first = await review(fraud.id, APPROVER, body, key);
    expect(first.resultCode).toBe(200);
    expect(await review(fraud.id, APPROVER, body, key)).toEqual(first);
  });
});
