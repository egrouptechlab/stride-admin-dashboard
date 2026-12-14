import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { auditValues } from "./core";
import { DEMO_STAFF } from "./seed";
import { issueMockToken, resetMockStore } from "./store";

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Page = {
  items: { id: number; action: string; user_name: string | null; created_at: string }[];
  totalItems: number;
};

function list(as: string, query: Record<string, string> = {}) {
  return handleMockRequest({
    method: "GET",
    path: "/audit-logs",
    routeTemplate: "/audit-logs",
    correlationId: "audit-test",
    token: issueMockToken(idOf(as)),
    query,
  });
}

beforeEach(() => resetMockStore());

describe("GET /audit-logs (spec X-05)", () => {
  it("lists entries newest first, with the actor's name", async () => {
    const page = (await list("samuel.kariuki")).data as Page;
    expect(page.items[0]).toMatchObject({ action: "LOGIN_SUCCESS", user_name: "Joseph Mwangi" });
    const times = page.items.map((row) => row.created_at);
    expect(times).toEqual([...times].sort().reverse());
  });

  it("filters by user, action, entity and a UTC time range", async () => {
    const byAction = (await list("samuel.kariuki", { action: "STAFF_ROLE_ASSIGNED" })).data as Page;
    expect(byAction.totalItems).toBe(1);
    const entity = (await list("samuel.kariuki", { entity_type: "user_account", entity_id: "17" }))
      .data as Page;
    expect(entity.items.map((row) => row.action)).toEqual(["STAFF_ROLE_ASSIGNED", "STAFF_CREATED"]);
    const range = (
      await list("samuel.kariuki", { from: "2026-11-03T00:00:00Z", to: "2026-11-04T00:00:00Z" })
    ).data as Page;
    expect(range.items.map((row) => row.action)).toEqual(["STAFF_STATUS_CHANGED"]);
  });

  it("needs psp.audit.view, except for a record's own history read with its page's permission", async () => {
    expect((await list("mercy.wambui")).resultCode).toBe(403);
    // An administrator (staff.manage) reads a staff account's history without the audit code.
    expect(
      (await list("ian.mugo", { entity_type: "user_account", entity_id: "17" })).resultCode
    ).toBe(200);
    expect(
      (await list("mercy.wambui", { entity_type: "user_account", entity_id: "17" })).resultCode
    ).toBe(403);
  });

  it("refuses an unknown filter or a malformed range", async () => {
    expect((await list("samuel.kariuki", { colour: "red" })).resultCode).toBe(422);
    expect((await list("samuel.kariuki", { from: "yesterday" })).resultCode).toBe(422);
  });

  it("is read-only", async () => {
    const reply = await handleMockRequest({
      method: "POST",
      path: "/audit-logs",
      routeTemplate: "/audit-logs",
      correlationId: "audit-test",
      token: issueMockToken(idOf("samuel.kariuki")),
      body: {},
    });
    expect(reply.resultCode).toBe(422);
  });
});

describe("audit values", () => {
  it("mask contact and ID numbers and drop secrets", () => {
    expect(
      auditValues({
        phone_number: "254712000101",
        id_number: "A1234567",
        password_hash: "$argon2id$…",
        client_secret: "s3cret",
        status: "ACTIVE",
        nested: { msisdn: "254722334455" },
      })
    ).toEqual({
      phone_number: "••••••••0101",
      id_number: "••••4567",
      status: "ACTIVE",
      nested: { msisdn: "••••••••4455" },
    });
  });
});

describe("sorting and totals for the stat tiles (CREAW lists)", () => {
  it("sorts oldest first on request and refuses a field it doesn't sort by", async () => {
    const reply = await list("samuel.kariuki", { sort: "created_at:asc", pageSize: "100" });
    const times = (reply.data as { items: { created_at: string }[] }).items.map((row) =>
      Date.parse(row.created_at)
    );
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect((await list("samuel.kariuki", { sort: "ip_address:asc" })).resultCode).toBe(422);
  });

  it("counts entries for today, the last 7 days and the attention groups over the whole log", async () => {
    const reply = await list("samuel.kariuki", { action: "STAFF_CREATED" });
    const data = reply.data as { totals: Record<string, number>; totalItems: number };
    expect(data.totals).toEqual({
      all: expect.any(Number),
      today: expect.any(Number),
      last7Days: expect.any(Number),
      accessChanges: expect.any(Number),
      apiClientEvents: expect.any(Number),
      merchantChanges: expect.any(Number),
    });
    expect(data.totals.all).toBeGreaterThan(data.totalItems);
    expect(data.totals.last7Days).toBeLessThanOrEqual(data.totals.all);
    for (const key of ["accessChanges", "apiClientEvents", "merchantChanges"])
      expect(data.totals[key]).toBeLessThanOrEqual(data.totals.last7Days);
  });
});
