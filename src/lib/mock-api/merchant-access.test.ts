import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiRequest } from "../api/transport";
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";

// Merchant users and API keys (spec ONB-09, ONB-10; contract → Onboarding setup and access).
// Seeded (seed-setup.ts): Acme has two users (Mwangi Karanja, admin and checker; jane.wairimu,
// maker) and two API clients (Acme ERP, LIVE; Acme test, SANDBOX). Tausi is still captured.
const ACME = 1;
const BARAKA = 2;
const TAUSI = 6;
const OFFICER = "brian.otieno";

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Reply = Awaited<ReturnType<typeof handleMockRequest>> & {
  errorCode?: string;
  errors?: { field: string; message: string }[];
};
const call = (
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  body?: unknown,
  key: string = crypto.randomUUID(),
  as = OFFICER
) =>
  handleMockRequest({
    method,
    path,
    routeTemplate,
    correlationId: "access-test",
    token: issueMockToken(idOf(as)),
    body,
    idempotencyKey: method === "GET" ? undefined : key,
  }) as Promise<Reply>;
const fields = (reply: Reply) => (reply.errors ?? []).map((error) => error.field);

type User = {
  id: number;
  user_account_id: number;
  person_id: number;
  email: string;
  status: string;
  roles: string[];
  locked: boolean;
  password_change_required: boolean;
  owner: boolean;
  invited_by: { name: string } | null;
  updated_at: string;
};
const users = async (id: number) =>
  ((await call("GET", `/merchants/${id}/users`, "/merchants/:id/users")).data as { items: User[] })
    .items;
const invite = (id: number, extra: Record<string, unknown> = {}) =>
  call("POST", `/merchants/${id}/users`, "/merchants/:id/users", {
    first_name: "Amani",
    middle_name: null,
    last_name: "Juma",
    email: "amani.juma@mail.example",
    phone_number: null,
    job_title: "Accountant",
    roles: ["MERCHANT_VIEWER"],
    ...extra,
  });

beforeEach(() => {
  resetMockStore();
});

describe("merchant users (ONB-09)", () => {
  it("invites a user with merchant roles only, as INVITED, recording who invited them", async () => {
    expect((await invite(ACME, { roles: [] })).resultCode).toBe(422);
    expect((await invite(ACME, { roles: ["PSP_ONBOARDING_OFFICER"] })).errorCode).toBe(
      "MERCHANT_ROLE_ONLY"
    );
    const reply = await invite(ACME);
    expect(reply.resultCode).toBe(201);
    const amani = (await users(ACME)).find((user) => user.email === "amani.juma@mail.example")!;
    expect(amani.status).toBe("INVITED");
    expect(amani.roles).toEqual(["MERCHANT_VIEWER"]);
    expect(amani.invited_by?.name).toBe("Brian Otieno");
  });

  it("reuses a person known by phone or email instead of creating another", async () => {
    const people = getMockStore().person.length;
    // Acme's director, already a person in identity.
    const reply = await invite(BARAKA, {
      first_name: "Mwangi",
      last_name: "Karanja",
      email: "MWANGI.KARANJA@mail.example",
      roles: ["MERCHANT_ADMIN"],
    });
    expect(reply.resultCode).toBe(201);
    expect(getMockStore().person.length).toBe(people);
    const acmeMwangi = (await users(ACME)).find((user) => user.email.startsWith("mwangi"))!;
    const barakaMwangi = (await users(BARAKA)).find((user) => user.email.startsWith("mwangi"))!;
    expect(barakaMwangi.person_id).toBe(acmeMwangi.person_id);
    expect(barakaMwangi.user_account_id).toBe(acmeMwangi.user_account_id);
  });

  it("reuses a person known by phone alone, whatever email is typed", async () => {
    const people = getMockStore().person.length;
    // Baraka's director, by phone, with an email identity hasn't seen.
    const reply = await invite(ACME, {
      first_name: "Halima",
      last_name: "Abdi",
      email: "halima.new@mail.example",
      phone_number: "0720 100 002",
    });
    expect(reply.resultCode).toBe(201);
    expect(getMockStore().person.length).toBe(people);
    const halima = (await users(ACME)).find((user) => user.person_id === 102);
    expect(halima).toBeDefined();
  });

  it("refuses to invite someone who is already a user of this merchant", async () => {
    expect((await invite(ACME, { email: "mwangi.karanja@mail.example" })).errorCode).toBe(
      "DUPLICATE"
    );
  });

  it("keeps roles per merchant: changing them at one merchant leaves the other alone", async () => {
    await invite(BARAKA, { email: "mwangi.karanja@mail.example", roles: ["MERCHANT_VIEWER"] });
    const atAcme = (await users(ACME)).find((user) => user.email.startsWith("mwangi"))!;
    const changed = await call(
      "PATCH",
      `/merchants/${ACME}/users/${atAcme.id}`,
      "/merchants/:id/users/:userId",
      { roles: ["MERCHANT_VIEWER"], updated_at: atAcme.updated_at }
    );
    expect(changed.resultCode).toBe(200);
    expect((await users(ACME)).find((user) => user.id === atAcme.id)!.roles).toEqual([
      "MERCHANT_VIEWER",
    ]);
    const atBaraka = (await users(BARAKA)).find((user) => user.email.startsWith("mwangi"))!;
    expect(atBaraka.roles).toEqual(["MERCHANT_VIEWER"]);
    const assignments = getMockStore().role_assignment.filter(
      (row) => row.user_account_id === atAcme.user_account_id && !row.is_deleted
    );
    expect(new Set(assignments.map((row) => row.organisation_id))).toEqual(new Set([ACME, BARAKA]));
  });

  it("removes a user from one merchant and leaves their other merchants untouched", async () => {
    await invite(BARAKA, { email: "mwangi.karanja@mail.example", roles: ["MERCHANT_CHECKER"] });
    const atAcme = (await users(ACME)).find((user) => user.email.startsWith("mwangi"))!;
    const removed = await call(
      "DELETE",
      `/merchants/${ACME}/users/${atAcme.id}`,
      "/merchants/:id/users/:userId"
    );
    expect(removed.resultCode).toBe(200);
    expect((await users(ACME)).some((user) => user.id === atAcme.id)).toBe(false);
    const atBaraka = (await users(BARAKA)).find((user) => user.email.startsWith("mwangi"))!;
    expect(atBaraka.roles).toEqual(["MERCHANT_CHECKER"]);
  });

  it("suspends with a reason, unlocks and forces a password change", async () => {
    const jane = (await users(ACME)).find((user) => user.email.startsWith("jane"))!;
    const base = `/merchants/${ACME}/users/${jane.id}`;
    expect(
      fields(
        await call("POST", `${base}/status`, "/merchants/:id/users/:userId/status", {
          action: "SUSPEND",
          updated_at: jane.updated_at,
        })
      )
    ).toEqual(["reason"]);
    expect(
      (
        await call("POST", `${base}/status`, "/merchants/:id/users/:userId/status", {
          action: "SUSPEND",
          reason: "Left the company",
          updated_at: jane.updated_at,
        })
      ).resultCode
    ).toBe(200);
    expect((await users(ACME)).find((user) => user.id === jane.id)!.status).toBe("SUSPENDED");

    getMockStore().failedLogins.set(`user:${jane.user_account_id}`, {
      count: 5,
      lockedUntil: Date.now() + 60_000,
    });
    expect((await users(ACME)).find((user) => user.id === jane.id)!.locked).toBe(true);
    await call("POST", `${base}/unlock`, "/merchants/:id/users/:userId/unlock");
    expect((await users(ACME)).find((user) => user.id === jane.id)!.locked).toBe(false);

    await call("POST", `${base}/password-change`, "/merchants/:id/users/:userId/password-change");
    expect((await users(ACME)).find((user) => user.id === jane.id)!.password_change_required).toBe(
      true
    );
  });

  it("is for holders of psp.merchant.edit; others only read", async () => {
    expect(
      (
        await call(
          "GET",
          `/merchants/${ACME}/users`,
          "/merchants/:id/users",
          undefined,
          undefined,
          "daniel.kiprop"
        )
      ).resultCode
    ).toBe(200);
    const reply = await call(
      "POST",
      `/merchants/${ACME}/users`,
      "/merchants/:id/users",
      { first_name: "A", last_name: "B", email: "a.b@mail.example", roles: ["MERCHANT_VIEWER"] },
      undefined,
      "daniel.kiprop"
    );
    expect(reply.resultCode).toBe(403);
  });
});

type Client = {
  id: number;
  environment: string;
  status: string;
  roles: string[];
  last_used_at: string | null;
  previous_secret_expires_at: string | null;
  updated_at: string;
};
const clients = async (id: number) =>
  (
    (await call("GET", `/merchants/${id}/api-clients`, "/merchants/:id/api-clients")).data as {
      items: Client[];
    }
  ).items;
const createClient = (id: number, extra: Record<string, unknown> = {}, key?: string) =>
  call(
    "POST",
    `/merchants/${id}/api-clients`,
    "/merchants/:id/api-clients",
    {
      name: "Shop integration",
      environment: "SANDBOX",
      allowed_ips: ["196.201.214.0/24"],
      access_token_ttl_seconds: 3600,
      roles: ["MERCHANT_MAKER"],
      ...extra,
    },
    key
  );
type Created = { client: Client; client_secret: string | null };

describe("API keys (ONB-10)", () => {
  it("returns the secret once, never a hash, and not again on a replay", async () => {
    const key = crypto.randomUUID();
    const first = await createClient(ACME, {}, key);
    expect(first.resultCode).toBe(201);
    const secret = (first.data as Created).client_secret!;
    expect(secret.length).toBeGreaterThanOrEqual(32);
    const listed = JSON.stringify(await clients(ACME));
    expect(listed).not.toContain(secret);
    expect(listed).not.toMatch(/hash/);
    const replay = await createClient(ACME, {}, key);
    expect((replay.data as Created).client_secret).toBeNull();
    expect((replay.data as Created).client.id).toBe((first.data as Created).client.id);
  });

  it("creates LIVE clients only for merchants with an active feature", async () => {
    expect((await createClient(TAUSI, { environment: "LIVE" })).errorCode).toBe("LIVE_NOT_ALLOWED");
    expect((await createClient(TAUSI)).resultCode).toBe(201);
    expect((await createClient(ACME, { environment: "LIVE" })).resultCode).toBe(201);
  });

  it("takes CIDR ranges, a token TTL in range and maker or viewer roles only", async () => {
    expect(fields(await createClient(ACME, { allowed_ips: ["196.201.214.1"] }))).toEqual([
      "allowed_ips",
    ]);
    expect(fields(await createClient(ACME, { access_token_ttl_seconds: 60 }))).toEqual([
      "access_token_ttl_seconds",
    ]);
    // Integration apps never approve and never manage users or keys.
    expect(fields(await createClient(ACME, { roles: ["MERCHANT_CHECKER"] }))).toEqual(["roles"]);
    expect(fields(await createClient(ACME, { roles: ["MERCHANT_ADMIN"] }))).toEqual(["roles"]);
  });

  it("rotates with a changeover: the old secret keeps working until an expiry a day out", async () => {
    const erp = (await clients(ACME)).find((client) => client.environment === "LIVE")!;
    const before = Date.now();
    const rotated = await call(
      "POST",
      `/merchants/${ACME}/api-clients/${erp.id}/rotate`,
      "/merchants/:id/api-clients/:clientId/rotate",
      { updated_at: erp.updated_at }
    );
    expect(rotated.resultCode).toBe(200);
    const { client, client_secret } = rotated.data as Created;
    expect(client_secret).toBeTruthy();
    const expires = Date.parse(client.previous_secret_expires_at!);
    expect(expires - before).toBeGreaterThanOrEqual(24 * 3600_000 - 1000);
    expect(expires - before).toBeLessThanOrEqual(24 * 3600_000 + 5000);
  });

  it("suspends and revokes with a reason; a revoked client stays revoked", async () => {
    const test = (await clients(ACME)).find((client) => client.environment === "SANDBOX")!;
    const status = (body: Record<string, unknown>) =>
      call(
        "POST",
        `/merchants/${ACME}/api-clients/${test.id}/status`,
        "/merchants/:id/api-clients/:clientId/status",
        body
      );
    expect(fields(await status({ action: "REVOKE", updated_at: test.updated_at }))).toEqual([
      "reason",
    ]);
    expect(
      (await status({ action: "REVOKE", reason: "Never used", updated_at: test.updated_at }))
        .resultCode
    ).toBe(200);
    const revoked = (await clients(ACME)).find((client) => client.id === test.id)!;
    expect(revoked.status).toBe("REVOKED");
    expect(
      (
        await status({
          action: "REACTIVATE",
          reason: "Changed our mind",
          updated_at: revoked.updated_at,
        })
      ).resultCode
    ).toBe(422);
    const rotate = await call(
      "POST",
      `/merchants/${ACME}/api-clients/${test.id}/rotate`,
      "/merchants/:id/api-clients/:clientId/rotate",
      { updated_at: revoked.updated_at }
    );
    expect(rotate.resultCode).toBe(422);
  });

  it("shows when each key was last used", async () => {
    const list = await clients(ACME);
    expect(list.find((client) => client.environment === "LIVE")!.last_used_at).not.toBeNull();
    expect(list.find((client) => client.environment === "SANDBOX")!.last_used_at).toBeNull();
  });
});
