import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// Collections work is the COO's (decided 2026-11-13); the CEO reads it and changes nothing.
const AGENT = "faith.njeri";
const SUPERVISOR = "daniel.kiprop";
const CEO = "samuel.kariuki";
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;

// Seeded cases (seed-collections.ts): 1 OPEN unknown reference on received payment 8813;
// 2 OPEN fractional amount on a raw C2B message; 3 IN_REVIEW; 4 REVERSAL_PENDING; 5 CLOSED.

type Row = Record<string, unknown>;

function call(
  method: "GET" | "POST",
  path: string,
  routeTemplate: ApiRouteTemplate,
  as: string,
  extra: { query?: Record<string, string>; body?: unknown; key?: string } = {}
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    query: extra.query,
    body: extra.body,
    idempotencyKey: extra.key ?? (method === "POST" ? crypto.randomUUID() : undefined),
    correlationId: "suspense-test",
    token: issueMockToken(idOf(as)),
  });
}

const list = (as = AGENT, query: Record<string, string> = {}) =>
  call("GET", "/collections/suspense-cases", "/collections/suspense-cases", as, { query });
const getCase = async (id: number) =>
  (await call("GET", `/collections/suspense-cases/${id}`, "/collections/suspense-cases/:id", AGENT))
    .data as Row;
const version = async (id: number) => (await getCase(id)).updated_at as string;

const write = async (
  id: number,
  action: "take" | "allocate" | "reverse" | "write-off",
  as: string,
  body: Row,
  key?: string
) =>
  call(
    "POST",
    `/collections/suspense-cases/${id}/${action}`,
    `/collections/suspense-cases/:id/${action}` as ApiRouteTemplate,
    as,
    { body: { updated_at: await version(id), ...body }, key }
  );

beforeEach(() => resetMockStore());

describe("GET /collections/suspense-cases (COL-04)", () => {
  it("lists the queue oldest first, with totals per status and the overdue count", async () => {
    const reply = (await list()).data as {
      items: Row[];
      totals: Record<string, number>;
      overdue_open: number;
    };
    const times = reply.items.map((row) => Date.parse(row.created_at as string));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(reply.totals).toEqual({ OPEN: 2, IN_REVIEW: 1, REVERSAL_PENDING: 1, CLOSED: 1 });
    expect(reply.overdue_open).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(reply)).not.toMatch(/254711002233/);
  });

  it("filters by status, reason and overdue", async () => {
    const open = (await list(AGENT, { status: "OPEN" })).data as { items: Row[] };
    expect(open.items.every((row) => row.status === "OPEN")).toBe(true);
    const fractional = (await list(AGENT, { reason_code: "FRACTIONAL_AMOUNT" })).data as {
      items: Row[];
    };
    expect(fractional.items.map((row) => row.id)).toEqual([2]);
    const overdue = (await list(AGENT, { overdue: "true" })).data as { items: Row[] };
    const now = Date.now();
    expect(
      overdue.items.every(
        (row) =>
          ["OPEN", "IN_REVIEW"].includes(row.status as string) &&
          Date.parse(row.sla_deadline_at as string) < now
      )
    ).toBe(true);
  });

  it("gives the raw C2B message for a case without a received payment", async () => {
    expect(await getCase(2)).toMatchObject({
      received_payment: null,
      c2b_message_id: expect.any(Number),
      amount: "1500.50",
      reason_code: "FRACTIONAL_AMOUNT",
    });
  });

  it("is refused without psp.collection.view", async () => {
    expect((await list("john.doe")).resultCode).toBe(403);
  });
});

describe("taking a case", () => {
  it("moves an OPEN case to IN_REVIEW with the agent's note, once", async () => {
    const reply = await write(1, "take", AGENT, { note: "Calling the customer back" });
    expect(reply.resultCode).toBe(200);
    expect(await getCase(1)).toMatchObject({
      status: "IN_REVIEW",
      status_description: "Calling the customer back",
      taken_by: { id: idOf(AGENT), name: "Faith Njeri" },
    });
    expect(await write(1, "take", AGENT, { note: "Again" })).toMatchObject({
      resultCode: 422,
      errorCode: "CASE_NOT_OPEN",
    });
  });

  it("needs a note of 3 to 255 characters and the current version", async () => {
    expect((await write(1, "take", AGENT, { note: "ok" })).resultCode).toBe(422);
    const stale = await call(
      "POST",
      "/collections/suspense-cases/1/take",
      "/collections/suspense-cases/:id/take",
      AGENT,
      { body: { note: "Calling back", updated_at: "2020-01-01T00:00:00Z" } }
    );
    expect(stale).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });
  });

  it("replays the same submission without taking twice", async () => {
    const key = crypto.randomUUID();
    const body = { note: "Calling back", updated_at: await version(1) };
    const send = () =>
      call(
        "POST",
        "/collections/suspense-cases/1/take",
        "/collections/suspense-cases/:id/take",
        AGENT,
        {
          body,
          key,
        }
      );
    expect((await send()).resultCode).toBe(200);
    expect((await send()).resultCode).toBe(200);
    expect(
      getMockStore().audit_log.filter((row) => row.action === "SUSPENSE_CASE_TAKEN")
    ).toHaveLength(1);
  });
});

describe("resolving a case (COO)", () => {
  it("is refused without psp.suspense.resolve", async () => {
    expect((await write(1, "write-off", CEO, { reason: "Tiny amount" })).resultCode).toBe(403);
    expect(
      (
        await call(
          "GET",
          "/collections/suspense-cases/1/allocation-options",
          "/collections/suspense-cases/:id/allocation-options",
          CEO
        )
      ).resultCode
    ).toBe(403);
  });

  it("explains which services can't take the money", async () => {
    const store = getMockStore();
    store.merchant_service.find((row) => row.service_code === "BARAKA_SALES")!.currency = "USD";
    store.organisation.find((row) => row.id === 5)!.status = "SUSPENDED";
    const reply = await call(
      "GET",
      "/collections/suspense-cases/1/allocation-options",
      "/collections/suspense-cases/:id/allocation-options",
      SUPERVISOR
    );
    const services = (reply.data as { services: Row[] }).services;
    expect(services.find((row) => row.service_code === "ACME_SHOP")).toMatchObject({
      eligible: true,
      reason: null,
    });
    expect(services.find((row) => row.service_code === "BARAKA_SALES")).toMatchObject({
      eligible: false,
      reason: "Currency USD, payment KES",
    });
    expect(services.find((row) => row.service_code === "PWANI_BILLS")).toMatchObject({
      eligible: false,
      reason: "Merchant not active",
    });
  });

  it("allocates an OPEN case: the payment goes to the service and the case closes", async () => {
    const acme = getMockStore().merchant_service.find((row) => row.service_code === "ACME_SHOP")!;
    const reply = await write(1, "allocate", SUPERVISOR, {
      merchant_service_id: acme.id,
      note: "Customer confirmed it was Acme invoice 1190",
    });
    expect(reply.resultCode).toBe(200);
    expect(await getCase(1)).toMatchObject({
      status: "CLOSED",
      resolution: "ALLOCATED_TO_MERCHANT",
      resolved_by: { id: idOf(SUPERVISOR), name: "Daniel Kiprop" },
      resolved_at: expect.any(String),
    });
    const payment = getMockStore().received_payment.find((row) => row.id === 8813)!;
    expect(payment).toMatchObject({
      status: "ALLOCATED",
      allocation_method: "MANUAL",
      organisation_id: acme.organisation_id,
      merchant_service_id: acme.id,
    });
    expect(
      getMockStore().merchant_webhook.some(
        (hook) => hook.event_type === "SUSPENSE_ALLOCATED" && hook.received_payment_id === 8813
      )
    ).toBe(true);
    expect(getMockStore().audit_log.some((row) => row.action === "SUSPENSE_ALLOCATED")).toBe(true);
  });

  it("refuses an allocation the services would refuse", async () => {
    const store = getMockStore();
    const baraka = store.merchant_service.find((row) => row.service_code === "BARAKA_SALES")!;
    baraka.currency = "USD";
    expect(
      await write(1, "allocate", SUPERVISOR, {
        merchant_service_id: baraka.id,
        note: "Baraka order",
      })
    ).toMatchObject({ resultCode: 422, errorCode: "CURRENCY_MISMATCH" });
    store.organisation.find((row) => row.id === 5)!.status = "SUSPENDED";
    const pwani = store.merchant_service.find((row) => row.service_code === "PWANI_BILLS")!;
    expect(
      await write(1, "allocate", SUPERVISOR, { merchant_service_id: pwani.id, note: "Water bill" })
    ).toMatchObject({ resultCode: 422, errorCode: "MERCHANT_NOT_ACTIVE" });
    expect(
      await write(2, "allocate", SUPERVISOR, { merchant_service_id: 1, note: "Acme" })
    ).toMatchObject({ resultCode: 422, errorCode: "NO_RECEIVED_PAYMENT" });
  });

  it("reversals: the case waits for the reversal and can't be acted on meanwhile", async () => {
    expect(
      (await write(3, "reverse", SUPERVISOR, { note: "No merchant claims it" })).resultCode
    ).toBe(200);
    expect(await getCase(3)).toMatchObject({
      status: "REVERSAL_PENDING",
      reversal_payout_reference: expect.stringMatching(/^po_/),
      resolution: null,
    });
    expect(await write(3, "write-off", SUPERVISOR, { reason: "Changed my mind" })).toMatchObject({
      resultCode: 422,
      errorCode: "CASE_CLOSED",
    });
  });

  it("writes off with a reason, and a closed case stays closed", async () => {
    expect((await write(2, "write-off", SUPERVISOR, { reason: "" })).resultCode).toBe(422);
    expect(
      (await write(2, "write-off", SUPERVISOR, { reason: "Cents can't be paid out" })).resultCode
    ).toBe(200);
    expect(await getCase(2)).toMatchObject({ status: "CLOSED", resolution: "WRITTEN_OFF" });
    expect(await write(5, "reverse", SUPERVISOR, { note: "Reopen" })).toMatchObject({
      resultCode: 422,
      errorCode: "CASE_CLOSED",
    });
  });

  it("needs a note to allocate or reverse (decided 2026-11-12)", async () => {
    expect(
      (await write(1, "allocate", SUPERVISOR, { merchant_service_id: 1, note: "" })).resultCode
    ).toBe(422);
    expect((await write(1, "reverse", SUPERVISOR, {})).resultCode).toBe(422);
  });
});

describe("sorting the queue", () => {
  it("sorts by SLA deadline, soonest first", async () => {
    const reply = (await list(AGENT, { sort: "sla_deadline_at:asc" })).data as { items: Row[] };
    const deadlines = reply.items.map((row) => Date.parse(row.sla_deadline_at as string));
    expect(deadlines).toEqual([...deadlines].sort((a, b) => a - b));
  });
});
