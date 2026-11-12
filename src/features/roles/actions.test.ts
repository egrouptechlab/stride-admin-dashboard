import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const sessionApi = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/api/session-api", async (original) => {
  const actual = await original<typeof import("@/lib/api/session-api")>();
  return {
    ...actual,
    withSessionApi: (async (...args: Parameters<typeof actual.withSessionApi>) => {
      sessionApi.calls += 1;
      return actual.withSessionApi(...args);
    }) as typeof actual.withSessionApi,
  };
});
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { createRoleAction, deleteRoleAction, saveMatrixAction, updateRoleAction } from "./actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const role = (code: string) => getMockStore().role.find((row) => row.code === code)!;
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("role actions", () => {
  it("refuse without psp.role.manage, before any API call", async () => {
    signInAs("samuel.kariuki");
    expect(
      await createRoleAction({
        code: "PSP_X",
        name: "X role",
        description: "",
        audience: "STAFF",
        permissions: [],
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
    expect(await saveMatrixAction({ changes: [], idempotencyKey: key() })).toMatchObject({
      resultCode: 403,
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("check the code, name and audience in the portal", async () => {
    signInAs("ian.mugo");
    const reply = await createRoleAction({
      code: "bad code",
      name: "X",
      description: "",
      audience: "SOMEONE",
      permissions: [],
      idempotencyKey: key(),
    });
    expect(reply.resultCode).toBe(422);
    expect(Object.keys(reply.fieldErrors ?? {}).sort()).toEqual(["audience", "code", "name"]);
    expect(sessionApi.calls).toBe(0);
  });

  it("create a role and pass the BFF's field errors back onto the form", async () => {
    signInAs("ian.mugo");
    const ok = await createRoleAction({
      code: "PSP_RISK_ANALYST",
      name: "Risk analyst",
      description: "",
      audience: "STAFF",
      permissions: ["psp.merchant.view"],
      idempotencyKey: key(),
    });
    expect(ok).toMatchObject({ success: true });
    const duplicate = await createRoleAction({
      code: "PSP_RISK_ANALYST",
      name: "Risk analyst 2",
      description: "",
      audience: "STAFF",
      permissions: [],
      idempotencyKey: key(),
    });
    expect(duplicate).toMatchObject({ success: false, fieldErrors: { code: "Already in use" } });
  });

  it("save the matrix, refusing a change to your own role with its code", async () => {
    signInAs("ian.mugo");
    const officer = role("PSP_ONBOARDING_OFFICER");
    expect(
      await saveMatrixAction({
        changes: [
          {
            role_id: officer.id,
            updated_at: officer.updated_at,
            grant: ["psp.collection.view"],
            revoke: [],
          },
        ],
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: true });
    const admin = role("PSP_ADMIN");
    expect(
      await saveMatrixAction({
        changes: [
          {
            role_id: admin.id,
            updated_at: admin.updated_at,
            grant: ["psp.ledger.adjust"],
            revoke: [],
          },
        ],
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403, message: expect.stringContaining("(SELF_ROLE)") });
  });

  it("rename and delete roles", async () => {
    signInAs("ian.mugo");
    const officer = role("PSP_ONBOARDING_OFFICER");
    expect(
      await updateRoleAction({
        roleId: officer.id,
        name: "Onboarding analyst",
        description: "",
        updatedAt: officer.updated_at,
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: true });
    expect(
      await deleteRoleAction({
        roleId: officer.id,
        updatedAt: role("PSP_ONBOARDING_OFFICER").updated_at,
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: false, message: expect.stringContaining("(SYSTEM_ROLE)") });
  });
});
