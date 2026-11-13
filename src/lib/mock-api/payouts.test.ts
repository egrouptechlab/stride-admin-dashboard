import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// `/payouts` (contract → Payouts, PAY-01): read-only, `psp.payout.view`.

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);

const OPERATOR = "mercy.wambui";
const COLLECTIONS_AGENT = "faith.njeri";
const FINANCE_ANALYST = "peter.omondi";
const ONBOARDING_OFFICER = "brian.otieno";

function get(
  path: string,
  routeTemplate: ApiRouteTemplate,
  query: Record<string, string | number> = {},
  as = OPERATOR
) {
  return handleMockRequest({
    method: "GET",
    path,
    routeTemplate,
    query,
    correlationId: "payouts-test",
    token: tokenFor(as),
  });
}

type Row = Record<string, unknown>;
type Page = { items: Row[]; totalItems: number; totals: Record<string, number> };
const list = async (query: Record<string, string | number> = {}, as = OPERATOR) =>
  (await get("/payouts", "/payouts", query, as)).data as Page;
const detail = async (publicId: string) =>
  (await get(`/payouts/${publicId}`, "/payouts/:publicId")).data as Row & {
    attempts: (Row & { events: Row[]; messages: (Row & { raw_payload: unknown })[] })[];
    hold: Row | null;
    approvals: Row[];
    screening: Row[];
    webhooks: Row[];
  };
const byReference = async (reference: string) =>
  (await list({ search: reference })).items[0] as Row;

beforeEach(() => resetMockStore());

describe("payout routes need psp.payout.view and are read-only", () => {
  it("refuses a user without the code", async () => {
    expect((await get("/payouts", "/payouts", {}, ONBOARDING_OFFICER)).resultCode).toBe(403);
    expect(
      (await get("/payouts/options", "/payouts/options", {}, ONBOARDING_OFFICER)).resultCode
    ).toBe(403);
  });

  it("lets collections and finance read payouts (decided 2026-11-12)", async () => {
    expect((await get("/payouts", "/payouts", {}, COLLECTIONS_AGENT)).resultCode).toBe(200);
    expect((await get("/payouts", "/payouts", {}, FINANCE_ANALYST)).resultCode).toBe(200);
  });

  it("refuses writes", async () => {
    const reply = await handleMockRequest({
      method: "POST",
      path: "/payouts",
      routeTemplate: "/payouts",
      correlationId: "payouts-test",
      token: tokenFor(OPERATOR),
      body: {},
    });
    expect(reply.resultCode).toBe(422);
  });

  it("serves merchants, providers and currencies for the filters", async () => {
    const data = (await get("/payouts/options", "/payouts/options")).data as {
      merchants: Row[];
      providers: Row[];
      currencies: string[];
    };
    expect(data.merchants.length).toBeGreaterThan(1);
    expect(data.providers).toContainEqual(
      expect.objectContaining({ code: "SAFKE", name: "Safaricom M-Pesa" })
    );
    expect(data.currencies).toContain("KES");
  });
});

describe("GET /payouts (PAY-01 list)", () => {
  it("lists newest first, with totals per status over the whole list", async () => {
    const page = await list();
    const created = page.items.map((row) => String(row.created_at));
    expect(created).toEqual([...created].sort().reverse());
    const all = Object.values(page.totals).reduce((sum, count) => sum + count, 0);
    expect(all).toBe(page.totalItems);
    const filtered = await list({ status: "SUCCESS" });
    expect(filtered.items.every((row) => row.status === "SUCCESS")).toBe(true);
    expect(filtered.totals).toEqual(page.totals);
  });

  it("filters by merchant, rail, destination type, origin, purpose, provider and batch", async () => {
    for (const [key, field] of [
      ["rail", "rail"],
      ["destination_type", "destination_type"],
      ["origin_system", "origin_system"],
      ["purpose", "purpose"],
      ["merchant_id", "merchant_id"],
    ] as const) {
      const sample = (await list()).items.find((row) => row[field] !== null)!;
      const rows = (await list({ [key]: String(sample[field]) })).items;
      expect(rows.length, key).toBeGreaterThan(0);
      expect(
        rows.every((row) => row[field] === sample[field]),
        key
      ).toBe(true);
    }
    const mpesa = (await list({ provider_id: 1 })).items;
    expect(mpesa.length).toBeGreaterThan(0);
    expect(mpesa.every((row) => (row.provider as Row).id === 1)).toBe(true);
    const batched = (await list()).items.find((row) => row.batch !== null)!;
    const batch = batched.batch as { id: number; client_batch_reference: string };
    const inBatch = (await list({ batch_id: batch.id })).items;
    expect(inBatch.length).toBeGreaterThan(1);
    expect(inBatch.every((row) => (row.batch as { id: number }).id === batch.id)).toBe(true);
  });

  it("filters by currency and failure code, for the dashboard's figures (PAY-11)", async () => {
    const kes = await list({ currency: "KES", pageSize: 100 });
    expect(kes.totalItems).toBe((await list()).totalItems);
    expect(kes.items.every((row) => row.currency === "KES")).toBe(true);
    expect((await list({ currency: "UGX" })).totalItems).toBe(0);
    const invalid = await list({ failure_code: "INVALID_ACCOUNT", pageSize: 100 });
    expect(invalid.totalItems).toBeGreaterThan(0);
    expect(invalid.items.every((row) => row.failure_code === "INVALID_ACCOUNT")).toBe(true);
    expect((await list({ failure_code: "NO_SUCH_CODE" })).totalItems).toBe(0);
  });

  it("finds a payout by client reference, payout id or provider receipt", async () => {
    const paid = await byReference("PAYROLL-NOV-014");
    expect(paid).toMatchObject({ client_reference: "PAYROLL-NOV-014", status: "SUCCESS" });
    expect((await list({ search: String(paid.public_id) })).items).toHaveLength(1);
    expect((await list({ search: "SJL8P3ZK1D" })).items[0].public_id).toBe(paid.public_id);
  });

  it("sorts by created_at, amount or status only", async () => {
    const amounts = (await list({ sort: "amount:desc" })).items.map((row) => Number(row.amount));
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    expect((await get("/payouts", "/payouts", { sort: "recipient_name:asc" })).resultCode).toBe(
      422
    );
    expect((await get("/payouts", "/payouts", { colour: "red" })).resultCode).toBe(422);
  });

  it("returns money as whole-unit strings, total debit = amount + fee", async () => {
    for (const row of (await list({ pageSize: 100 })).items) {
      for (const field of ["amount", "fee_amount", "total_debit"])
        expect(row[field], field).toMatch(/^\d+$/);
      expect(BigInt(String(row.total_debit))).toBe(
        BigInt(String(row.amount)) + BigInt(String(row.fee_amount))
      );
    }
  });

  it("shows destinations only masked (at most four digits), never the number", async () => {
    const page = await list({ pageSize: 100 });
    for (const row of page.items) {
      expect(String(row.destination_masked).replace(/\D/g, "").length).toBeLessThanOrEqual(4);
      expect(row).not.toHaveProperty("msisdn");
      expect(row).not.toHaveProperty("destination_enc");
    }
  });

  it("always carries failure_code on FAILED and RETURNED payouts", async () => {
    const ended = (await list({ pageSize: 100 })).items.filter((row) =>
      ["FAILED", "RETURNED"].includes(String(row.status))
    );
    expect(ended.map((row) => row.status)).toEqual(expect.arrayContaining(["FAILED", "RETURNED"]));
    expect(ended.every((row) => typeof row.failure_code === "string")).toBe(true);
  });

  it("has no rail or provider before the first submission", async () => {
    const waiting = (await list({ status: "PENDING_APPROVAL" })).items[0];
    expect(waiting).toMatchObject({ rail: null, provider: null });
  });
});

describe("GET /payouts/:publicId (PAY-01 detail)", () => {
  it("answers 404 for an unknown payout", async () => {
    expect((await get("/payouts/nope", "/payouts/:publicId")).resultCode).toBe(404);
  });

  it("shows the attempts, oldest first, with events and provider messages", async () => {
    const paid = await detail(String((await byReference("PAYROLL-NOV-014")).public_id));
    expect(paid.attempts.map((attempt) => attempt.attempt_no)).toEqual([1]);
    const [attempt] = paid.attempts;
    expect(attempt).toMatchObject({
      status: "SUCCESS",
      provider_transaction_id: "SJL8P3ZK1D",
      provider: expect.objectContaining({ code: "SAFKE" }),
    });
    const events = attempt.events.map((event) => String(event.created_at));
    expect(events).toEqual([...events].sort());
    expect(attempt.messages.length).toBeGreaterThan(0);
    expect(paid.route).toMatchObject({ rail: "MOBILE_MONEY" });
    expect(paid.funding_account).toMatchObject({ provider_name: "Safaricom M-Pesa" });
  });

  it("masks phone and account numbers inside raw provider payloads (decided 2026-11-12)", async () => {
    for (const row of (await list({ pageSize: 100 })).items) {
      const payout = await detail(String(row.public_id));
      const payloads = JSON.stringify(
        payout.attempts.flatMap((attempt) => attempt.messages.map((m) => m.raw_payload))
      );
      expect(payloads, String(row.client_reference)).not.toMatch(/\d{9,}/);
    }
  });

  it("shows the ledger hold payout:<id> with its state, and none before funds are reserved", async () => {
    const paid = await detail(String((await byReference("PAYROLL-NOV-014")).public_id));
    expect(paid.hold).toMatchObject({
      reference: expect.stringMatching(/^payout:\d+$/),
      status: "CAPTURED",
      amount: paid.total_debit,
    });
    const fresh = (await list({ status: "VALIDATED" })).items[0];
    expect((await detail(String(fresh.public_id))).hold).toBeNull();
  });

  it("shows approvals, screening and the merchant webhooks", async () => {
    const cancelled = (await list({ status: "CANCELLED" })).items[0];
    const payout = await detail(String(cancelled.public_id));
    expect(payout.screening).toContainEqual(
      expect.objectContaining({ result: "HIT", review_outcome: "CONFIRMED_HIT" })
    );
    const paid = await detail(String((await byReference("PAYROLL-NOV-014")).public_id));
    expect(paid.webhooks).toContainEqual(
      expect.objectContaining({ event_type: "PAYOUT_SUCCESS", status: "DELIVERED" })
    );
    const approved = (await list({ pageSize: 100 })).items.find(
      (row) => row.origin_system === "MERCHANT_PORTAL" && row.status === "SUCCESS"
    );
    if (approved)
      expect((await detail(String(approved.public_id))).approvals.length).toBeGreaterThan(0);
  });

  it("links a refund to the suspense case it came from", async () => {
    const refund = (await list({ origin_system: "COLLECTION_REFUND" })).items[0];
    expect(refund.origin_reference).toMatch(/^suspense_case:\d+$/);
  });
});
