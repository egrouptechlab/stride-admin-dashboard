import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { getEffectiveGrants } from "../auth/permissions";
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

const ADMIN = "ian.mugo"; // PSP administrator only
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Role = {
  id: number;
  code: string;
  is_system: boolean;
  permissions: string[];
  member_count: number;
  updated_at: string;
};

function call(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  routeTemplate: ApiRouteTemplate,
  as = ADMIN,
  body?: unknown
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    body,
    idempotencyKey: method === "GET" ? undefined : crypto.randomUUID(),
    correlationId: "roles-test",
    token: issueMockToken(idOf(as)),
  });
}

const roles = async () => (await call("GET", "/roles", "/roles")).data as Role[];
const roleOf = async (code: string) => (await roles()).find((role) => role.code === code)!;
const saveMatrix = (changes: unknown[], as = ADMIN) =>
  call("POST", "/roles/permissions", "/roles/permissions", as, { changes });

beforeEach(() => resetMockStore());

describe("reading roles and permissions", () => {
  it("lists roles with whether they're built in, how many hold them and their version", async () => {
    const officer = await roleOf("PSP_ONBOARDING_OFFICER");
    expect(officer).toMatchObject({ is_system: true, updated_at: expect.any(String) });
    expect(officer.member_count).toBeGreaterThanOrEqual(1);
  });

  it("serves the permission catalogue grouped by area", async () => {
    const catalogue = (await call("GET", "/permissions", "/permissions")).data as {
      code: string;
      area: string;
      audience: string;
    }[];
    expect(catalogue).toContainEqual(
      expect.objectContaining({ code: "psp.kyb.approve", area: "Onboarding", audience: "STAFF" })
    );
    expect(catalogue).toContainEqual(
      expect.objectContaining({
        code: "merchant.payout.approve",
        area: "Merchant portal",
        audience: "MERCHANT",
      })
    );
  });
});

describe("creating and editing roles", () => {
  it("creates a custom role that can then be assigned and grants its permissions", async () => {
    const reply = await call("POST", "/roles", "/roles", ADMIN, {
      code: "PSP_RISK_ANALYST",
      name: "Risk analyst",
      description: "Reads merchants and payouts",
      audience: "STAFF",
      permissions: ["psp.merchant.view", "psp.payout.view"],
    });
    expect(reply.resultCode).toBe(201);
    expect(await roleOf("PSP_RISK_ANALYST")).toMatchObject({ is_system: false, member_count: 0 });
    expect(getMockStore().audit_log.some((row) => row.action === "ROLE_CREATED")).toBe(true);
  });

  it("refuses a duplicate code, a bad code and a permission of the other audience", async () => {
    const base = { name: "X role", description: null, audience: "STAFF", permissions: [] };
    expect(
      await call("POST", "/roles", "/roles", ADMIN, { ...base, code: "PSP_ADMIN" })
    ).toMatchObject({
      resultCode: 422,
      errorCode: "DUPLICATE",
    });
    expect(
      (await call("POST", "/roles", "/roles", ADMIN, { ...base, code: "bad" })).resultCode
    ).toBe(422);
    expect(
      await call("POST", "/roles", "/roles", ADMIN, {
        ...base,
        code: "PSP_X",
        permissions: ["merchant.payout.create"],
      })
    ).toMatchObject({ resultCode: 422, errorCode: "AUDIENCE_MISMATCH" });
  });

  it("renames a role but never changes its code", async () => {
    const officer = await roleOf("PSP_ONBOARDING_OFFICER");
    const reply = await call("PATCH", `/roles/${officer.id}`, "/roles/:id", ADMIN, {
      name: "Onboarding analyst",
      description: "Captures merchants",
      updated_at: officer.updated_at,
    });
    expect(reply.resultCode).toBe(200);
    expect(await roleOf("PSP_ONBOARDING_OFFICER")).toMatchObject({
      code: "PSP_ONBOARDING_OFFICER",
    });
  });

  it("is refused without psp.role.manage", async () => {
    expect(
      (await call("POST", "/roles", "/roles", "samuel.kariuki", { code: "PSP_X" })).resultCode
    ).toBe(403);
    expect((await saveMatrix([], "faith.njeri")).resultCode).toBe(403);
  });
});

describe("the matrix save", () => {
  it("changes a built-in role's permissions, and its holders' access with it", async () => {
    const officer = await roleOf("PSP_ONBOARDING_OFFICER");
    const reply = await saveMatrix([
      {
        role_id: officer.id,
        updated_at: officer.updated_at,
        grant: ["psp.collection.view"],
        revoke: ["psp.kyb.review"],
      },
    ]);
    expect(reply.resultCode).toBe(200);
    const codes = getEffectiveGrants(idOf("brian.otieno")).map((grant) => grant.permissionCode);
    expect(codes).toContain("psp.collection.view");
    expect(codes).not.toContain("psp.kyb.review");
    expect(getMockStore().audit_log.some((row) => row.action === "ROLE_PERMISSIONS_CHANGED")).toBe(
      true
    );
  });

  it("refuses a change to a role you hold, and applies none of the batch", async () => {
    const admin = await roleOf("PSP_ADMIN");
    const officer = await roleOf("PSP_ONBOARDING_OFFICER");
    const reply = await saveMatrix([
      {
        role_id: officer.id,
        updated_at: officer.updated_at,
        grant: ["psp.collection.view"],
        revoke: [],
      },
      { role_id: admin.id, updated_at: admin.updated_at, grant: ["psp.ledger.adjust"], revoke: [] },
    ]);
    expect(reply).toMatchObject({ resultCode: 403, errorCode: "SELF_ROLE" });
    expect((await roleOf("PSP_ONBOARDING_OFFICER")).permissions).not.toContain(
      "psp.collection.view"
    );
  });

  it("refuses a stale version, an unknown code and a code of the other audience", async () => {
    const officer = await roleOf("PSP_ONBOARDING_OFFICER");
    expect(
      await saveMatrix([
        {
          role_id: officer.id,
          updated_at: "2020-01-01T00:00:00Z",
          grant: ["psp.collection.view"],
          revoke: [],
        },
      ])
    ).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });
    expect(
      await saveMatrix([
        { role_id: officer.id, updated_at: officer.updated_at, grant: ["psp.made.up"], revoke: [] },
      ])
    ).toMatchObject({ resultCode: 422, errorCode: "UNKNOWN_PERMISSION" });
    expect(
      await saveMatrix([
        {
          role_id: officer.id,
          updated_at: officer.updated_at,
          grant: ["merchant.payout.create"],
          revoke: [],
        },
      ])
    ).toMatchObject({ resultCode: 422, errorCode: "AUDIENCE_MISMATCH" });
  });
});

describe("deleting roles", () => {
  it("deletes an unused custom role only", async () => {
    await call("POST", "/roles", "/roles", ADMIN, {
      code: "PSP_TEMP",
      name: "Temporary",
      description: null,
      audience: "STAFF",
      permissions: [],
    });
    const temp = await roleOf("PSP_TEMP");
    expect(
      (
        await call("DELETE", `/roles/${temp.id}`, "/roles/:id", ADMIN, {
          updated_at: temp.updated_at,
        })
      ).resultCode
    ).toBe(200);
    expect((await roles()).some((role) => role.code === "PSP_TEMP")).toBe(false);
    const officer = await roleOf("PSP_ONBOARDING_OFFICER");
    expect(
      await call("DELETE", `/roles/${officer.id}`, "/roles/:id", ADMIN, {
        updated_at: officer.updated_at,
      })
    ).toMatchObject({ resultCode: 422, errorCode: "SYSTEM_ROLE" });
  });
});
