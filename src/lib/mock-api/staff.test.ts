import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiRequest } from "../api/transport";
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore, resolveMockToken } from "./store";

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
const ADMIN = idOf("ian.mugo");

type Reply = Awaited<ReturnType<typeof handleMockRequest>> & {
  errorCode?: string;
  errors?: { field: string; message: string }[];
};
function call(
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  options: { body?: unknown; as?: number; key?: string; query?: Record<string, string> } = {}
): Promise<Reply> {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    correlationId: "staff-test",
    token: issueMockToken(options.as ?? ADMIN),
    body: options.body,
    query: options.query,
    idempotencyKey: options.key,
  }) as Promise<Reply>;
}
const staffRow = async (id: number) =>
  (await call("GET", `/users/${id}`, "/users/:id")).data as {
    updated_at: string;
    status: string;
    roles: { code: string }[];
    channel_access: { channel: string; status: string }[];
  };
const newStaff = {
  first_name: "Amina",
  last_name: "Hassan",
  username: "Amina.Hassan",
  email: "Amina.Hassan@onwards.example",
  phone_number: "0712 999 001",
};

beforeEach(() => resetMockStore());

describe("staff list and detail", () => {
  it("lists staff accounts only, with masked phones and no secrets", async () => {
    const reply = await call("GET", "/users", "/users", { query: { pageSize: "100" } });
    const rows = (reply.data as { items: Record<string, unknown>[] }).items;
    expect(rows.map((row) => row.username)).not.toContain("jane.wairimu");
    expect(rows).toHaveLength(DEMO_STAFF.length - 1);
    const text = JSON.stringify(reply);
    expect(text).not.toMatch(/254712000|password|phone_number"/);
    expect(text).toContain("••••••0101");
  });

  it("filters by status and username prefix, and refuses identity's unsupported filters", async () => {
    const suspended = await call("GET", "/users", "/users", { query: { status: "SUSPENDED" } });
    expect(
      (suspended.data as { items: { username: string }[] }).items.map((row) => row.username)
    ).toEqual(["tom.ochieng"]);
    const found = await call("GET", "/users", "/users", { query: { search: "tom" } });
    expect(
      (found.data as { items: { username: string }[] }).items.map((row) => row.username)
    ).toEqual(["tom.ochieng"]);
    const role = await call("GET", "/users", "/users", { query: { role_code: "PSP_COO" } });
    expect(role.resultCode).toBe(422);
    const byName = await call("GET", "/users", "/users", { query: { sort: "name:asc" } });
    expect(byName.resultCode).toBe(422);
  });

  it("filters by the day an account was created, as identity's from/to do", async () => {
    const all = (await call("GET", "/users", "/users", { query: { pageSize: "100" } })).data as {
      items: { username: string; created_at: string }[];
    };
    const newest = all.items.reduce((a, b) => (a.created_at > b.created_at ? a : b));
    const after = new Date(Date.parse(newest.created_at) + 1).toISOString();
    const none = await call("GET", "/users", "/users", { query: { from: after } });
    expect((none.data as { items: unknown[] }).items).toEqual([]);
    const upTo = await call("GET", "/users", "/users", {
      query: { pageSize: "100", to: after },
    });
    expect((upTo.data as { items: unknown[] }).items).toHaveLength(all.items.length);
    const bad = await call("GET", "/users", "/users", { query: { from: "yesterday" } });
    expect(bad.resultCode).toBe(422);
  });

  it("is refused without psp.staff.manage, and 404s for a merchant's user", async () => {
    expect((await call("GET", "/users", "/users", { as: idOf("samuel.kariuki") })).resultCode).toBe(
      403
    );
    expect((await call("GET", `/users/${idOf("jane.wairimu")}`, "/users/:id")).resultCode).toBe(
      404
    );
  });
});

describe("creating staff", () => {
  it("creates a pending staff account with normalised details and an audit row", async () => {
    const reply = await call("POST", "/users", "/users", { body: newStaff, key: "k-create" });
    expect(reply).toMatchObject({
      resultCode: 201,
      data: {
        username: "amina.hassan",
        email: "amina.hassan@onwards.example",
        status: "PENDING",
        roles: [],
      },
    });
    const store = getMockStore();
    const person = store.person.at(-1)!;
    expect(person.phone_number).toBe("254712999001");
    expect(store.audit_log.at(-1)).toMatchObject({
      action: "STAFF_CREATED",
      user_account_id: ADMIN,
      new_values: { username: "amina.hassan", phone_number: "••••••••9001" },
    });
  });

  it("applies a retried submission once and refuses the key with other details", async () => {
    const before = getMockStore().user_account.length;
    const first = await call("POST", "/users", "/users", { body: newStaff, key: "k-1" });
    const retry = await call("POST", "/users", "/users", { body: newStaff, key: "k-1" });
    expect(retry).toEqual(first);
    expect(getMockStore().user_account.length).toBe(before + 1);
    const changed = await call("POST", "/users", "/users", {
      body: { ...newStaff, last_name: "Other" },
      key: "k-1",
    });
    expect(changed).toMatchObject({ resultCode: 422, errorCode: "IDEMPOTENCY_CONFLICT" });
  });

  it("refuses a username, email or phone already in use, on the field", async () => {
    const reply = await call("POST", "/users", "/users", {
      body: {
        ...newStaff,
        username: "brian.otieno",
        email: "faith.njeri@onwards.example",
        phone_number: "0712000108",
      },
    });
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "DUPLICATE" });
    expect(reply.errors!.map((error) => error.field).sort()).toEqual([
      "email",
      "phone_number",
      "username",
    ]);
  });

  it("reuses a person known by email instead of duplicating them", async () => {
    const store = getMockStore();
    store.person.push({
      id: 900,
      first_name: "Amina",
      middle_name: null,
      last_name: "Hassan",
      phone_number: null,
      email: "amina.hassan@onwards.example",
      is_deleted: false,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    });
    await call("POST", "/users", "/users", { body: newStaff });
    expect(store.user_account.at(-1)!.person_id).toBe(900);
    expect(store.person.filter((row) => row.email === "amina.hassan@onwards.example")).toHaveLength(
      1
    );
  });

  it("refuses invalid details with the field at fault", async () => {
    const reply = await call("POST", "/users", "/users", {
      body: { ...newStaff, username: "a", email: "nope", phone_number: "12" },
    });
    expect(reply.resultCode).toBe(422);
    expect(reply.errors!.map((error) => error.field).sort()).toEqual([
      "email",
      "phone_number",
      "username",
    ]);
  });
});

describe("editing staff", () => {
  it("refuses an edit based on an old version, returning the fresh record", async () => {
    const id = idOf("brian.otieno");
    const { updated_at } = await staffRow(id);
    expect(
      (
        await call("PATCH", `/users/${id}`, "/users/:id", {
          body: { last_name: "Otieno-Were", updated_at },
        })
      ).resultCode
    ).toBe(200);
    const stale = await call("PATCH", `/users/${id}`, "/users/:id", {
      body: { last_name: "Again", updated_at },
    });
    expect(stale).toMatchObject({
      resultCode: 409,
      errorCode: "STALE_VERSION",
      data: { last_name: "Otieno-Were" },
    });
  });
});

describe("status, roles and channel access", () => {
  it("never lets an administrator change their own access", async () => {
    const self = await staffRow(ADMIN);
    for (const reply of [
      await call("POST", `/users/${ADMIN}/status`, "/users/:id/status", {
        body: { status: "SUSPENDED", reason: "Testing", updated_at: self.updated_at },
      }),
      await call("POST", `/users/${ADMIN}/roles`, "/users/:id/roles", {
        body: { role_code: "PSP_CEO" },
      }),
      await call("DELETE", `/users/${ADMIN}/roles/PSP_ADMIN`, "/users/:id/roles/:roleCode"),
      await call("POST", `/users/${ADMIN}/channel-access`, "/users/:id/channel-access", {
        body: { channel: "BACK_OFFICE", status: "BLOCKED", reason: "Testing" },
      }),
    ])
      expect(reply).toMatchObject({ resultCode: 403, errorCode: "SELF_ACCESS" });
  });

  it("suspends with a reason, ends the account's sessions, and records it", async () => {
    const id = idOf("faith.njeri");
    const session = issueMockToken(id);
    const { updated_at } = await staffRow(id);
    expect(
      (
        await call("POST", `/users/${id}/status`, "/users/:id/status", {
          body: { status: "SUSPENDED", reason: "  ", updated_at },
        })
      ).resultCode
    ).toBe(422);
    const reply = await call("POST", `/users/${id}/status`, "/users/:id/status", {
      body: { status: "SUSPENDED", reason: "Left the team", updated_at },
    });
    expect(reply).toMatchObject({
      resultCode: 200,
      data: { status: "SUSPENDED", status_description: "Left the team" },
    });
    expect(resolveMockToken(session)).toBeUndefined();
    expect(getMockStore().audit_log.at(-1)).toMatchObject({
      action: "STAFF_STATUS_CHANGED",
      entity_id: id,
    });
  });

  it("can't activate an invited account; it activates by setting its password", async () => {
    const id = idOf("alex.kimani");
    const { updated_at } = await staffRow(id);
    const reply = await call("POST", `/users/${id}/status`, "/users/:id/status", {
      body: { status: "ACTIVE", reason: "Start now", updated_at },
    });
    expect(reply.resultCode).toBe(422);
  });

  it("assigns staff roles only, once, and removes them", async () => {
    const id = idOf("brian.otieno");
    expect(
      await call("POST", `/users/${id}/roles`, "/users/:id/roles", {
        body: { role_code: "MERCHANT_MAKER" },
      })
    ).toMatchObject({ resultCode: 422, errorCode: "STAFF_ROLE_ONLY" });
    expect(
      await call("POST", `/users/${id}/roles`, "/users/:id/roles", {
        body: { role_code: "PSP_CBO" },
      })
    ).toMatchObject({ resultCode: 422, errorCode: "DUPLICATE" });
    expect(
      (
        await call("POST", `/users/${id}/roles`, "/users/:id/roles", {
          body: { role_code: "PSP_CEO" },
        })
      ).resultCode
    ).toBe(200);
    expect((await staffRow(id)).roles.map((role) => role.code)).toEqual(["PSP_CBO", "PSP_CEO"]);
    expect(
      (await call("DELETE", `/users/${id}/roles/PSP_CEO`, "/users/:id/roles/:roleCode")).resultCode
    ).toBe(200);
    expect(
      (await call("DELETE", `/users/${id}/roles/PSP_CEO`, "/users/:id/roles/:roleCode")).resultCode
    ).toBe(404);
    // Re-adding a removed role restores its row rather than creating another (spec rule 10).
    const before = getMockStore().role_assignment.length;
    await call("POST", `/users/${id}/roles`, "/users/:id/roles", {
      body: { role_code: "PSP_CEO" },
    });
    expect(getMockStore().role_assignment.length).toBe(before);
  });

  it("blocks the back office channel, which ends sessions and refuses sign-in", async () => {
    const id = idOf("peter.omondi");
    const session = issueMockToken(id);
    const reply = await call("POST", `/users/${id}/channel-access`, "/users/:id/channel-access", {
      body: { channel: "BACK_OFFICE", status: "BLOCKED", reason: "Investigation" },
    });
    expect(reply.resultCode).toBe(200);
    expect(resolveMockToken(session)).toBeUndefined();
    expect((await staffRow(id)).channel_access).toEqual([
      expect.objectContaining({ channel: "BACK_OFFICE", status: "BLOCKED" }),
    ]);
    const login = await handleMockRequest({
      method: "POST",
      path: "/auth/login",
      routeTemplate: "/auth/login",
      correlationId: "x",
      body: { username: "peter.omondi", password: "onwards-demo" },
    });
    expect(login).toMatchObject({ resultCode: 403, errorCode: "CHANNEL_BLOCKED" });
    const unblock = await call("POST", `/users/${id}/channel-access`, "/users/:id/channel-access", {
      body: { channel: "BACK_OFFICE", status: "ACTIVE", reason: "Cleared" },
    });
    expect(unblock.resultCode).toBe(200);
  });
});

describe("roles", () => {
  it("lists the platform roles with their audience and permissions, read-only", async () => {
    const reply = await call("GET", "/roles", "/roles");
    const roles = reply.data as { code: string; audience: string; permissions: string[] }[];
    expect(roles.find((role) => role.code === "PSP_FINANCE")).toMatchObject({
      audience: "STAFF",
    });
    expect(roles.find((role) => role.code === "MERCHANT_MAKER")).toMatchObject({
      audience: "MERCHANT",
    });
    expect((await call("POST", "/roles", "/roles", { body: { code: "NEW" } })).resultCode).toBe(
      422
    );
  });
});

describe("sorting and totals for the stat tiles (CREAW lists)", () => {
  it("sorts staff by username and refuses a field it doesn't sort by", async () => {
    const reply = await call("GET", "/users", "/users", {
      query: { sort: "username:asc", pageSize: "100" },
    });
    const names = (reply.data as { items: { username: string }[] }).items.map(
      (row) => row.username
    );
    expect(names).toEqual([...names].sort());
    expect(
      (await call("GET", "/users", "/users", { query: { sort: "email:asc" } })).resultCode
    ).toBe(422);
  });

  it("counts staff by account status over the whole list", async () => {
    const reply = await call("GET", "/users", "/users", { query: { status: "SUSPENDED" } });
    const data = reply.data as { totals: Record<string, number>; totalItems: number };
    expect(data.totals.SUSPENDED).toBe(data.totalItems);
    expect(data.totals.ACTIVE).toBeGreaterThan(data.totals.SUSPENDED);
  });
});
