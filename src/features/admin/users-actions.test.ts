import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ userId: 1, token: "" }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: state.token }) }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session-server", () => ({
  requireSession: async () => ({
    user: { id: state.userId },
    grants: (await import("@/lib/auth/permissions")).getEffectiveGrants(state.userId),
  }),
}));
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { getEffectiveGrants } from "@/lib/auth/permissions";
import {
  createPermissionAction,
  createRoleAction,
  createUserAction,
  updateUserAction,
  setUserRoleAction,
} from "./actions";

beforeEach(() => {
  resetMockStore();
  state.userId = 1;
  state.token = issueMockToken(1);
});
const asUser = (id: number) => {
  state.userId = id;
  state.token = issueMockToken(id);
};

describe("staff administration Server Actions", () => {
  it("creates only render-safe staff data and soft-disables another account", async () => {
    const created = await createUserAction({
      firstName: "Amina",
      lastName: "Test",
      username: "amina.test",
      email: "amina@example.org",
      phoneNumber: "0712345678",
    });
    expect(created.resultCode).toBe(201);
    expect(JSON.stringify(created)).not.toContain("amina@example.org");
    expect(JSON.stringify(created)).not.toContain("0712345678");
    const id = created.data!.id;
    expect(
      (await updateUserAction({ id, firstName: "Amina", lastName: "Test", status: "DISABLED" }))
        .resultCode
    ).toBe(200);
    expect(getMockStore().user.find((row) => row.id === id)?.status).toBe("DISABLED");
    expect(getMockStore().audit_logs.at(-1)?.entity_type).toBe("user");
  });

  it("saves a middle name and puts the API's field errors on the form's fields", async () => {
    const created = await createUserAction({
      firstName: "Amina",
      middleName: "Njeri",
      lastName: "Test",
      username: "amina.test",
    });
    expect(created.resultCode).toBe(201);
    expect(getMockStore().user.find((row) => row.id === created.data!.id)?.middle_name).toBe(
      "Njeri"
    );
    // Usernames are unique ignoring case; the duplicate lands on the username field.
    const duplicate = await createUserAction({
      firstName: "Other",
      lastName: "Person",
      username: "AMINA.TEST",
    });
    expect(duplicate.resultCode).toBe(422);
    expect(duplicate.fieldErrors).toEqual({ username: "Already in use" });
    // Our own validation names its fields too, before any API call.
    const invalid = await createUserAction({ firstName: "", lastName: "X", username: "a" });
    expect(invalid.resultCode).toBe(422);
    expect(invalid.fieldErrors).toMatchObject({
      firstName: "Required",
      username: "Use at least 3 characters",
    });
  });

  it("upper-cases new role and permission codes and flags taken ones", async () => {
    const role = await createRoleAction({ code: "test_role", name: "Test role" });
    expect(role.resultCode).toBe(201);
    expect(getMockStore().role.find((row) => row.id === role.data!.id)?.code).toBe("TEST_ROLE");
    expect((await createRoleAction({ code: "TEST_ROLE", name: "Again" })).fieldErrors).toEqual({
      code: "Already in use",
    });
    // A code the dialog couldn't clean up says what format is expected, on the code field.
    expect((await createRoleAction({ code: "2ND ROLE", name: "Second" })).fieldErrors).toEqual({
      code: "Start with a letter; use capital letters, digits and underscores",
    });
    const permission = await createPermissionAction({
      code: "test_perm",
      module: "test",
      name: "Test permission",
    });
    expect(permission.resultCode).toBe(201);
    expect(getMockStore().permission.find((row) => row.id === permission.data!.id)).toMatchObject({
      code: "TEST_PERM",
      module: "TEST",
    });
  });

  it("rejects self lockout and unauthorized staff changes", async () => {
    expect(
      (await updateUserAction({ id: 1, firstName: "Judy", lastName: "Mwangi", status: "DISABLED" }))
        .resultCode
    ).toBe(403);
    asUser(3);
    expect(
      (await updateUserAction({ id: 4, firstName: "Altered", lastName: "User" })).resultCode
    ).toBe(403);
  });

  it("assigns a scoped role, rejects broadening scope, and keeps administrator grant", async () => {
    const assigned = await setUserRoleAction({ userId: 4, roleId: 4, pillarId: 2, enabled: true });
    expect(assigned.resultCode).toBe(200);
    expect(
      getMockStore().user_role.some(
        (row) => row.user_id === 4 && row.role_id === 4 && row.pillar_id === 2 && !row.is_deleted
      )
    ).toBe(true);
    asUser(3);
    expect(
      (await setUserRoleAction({ userId: 4, roleId: 1, pillarId: null, enabled: true })).resultCode
    ).toBe(403);
    asUser(1);
    expect(
      (await setUserRoleAction({ userId: 1, roleId: 1, pillarId: null, enabled: false })).resultCode
    ).toBe(403);
  });

  it("revokes and reassigns a role in place, restoring a deleted link", async () => {
    const link = () =>
      getMockStore().user_role.filter(
        (row) => row.user_id === 4 && row.role_id === 4 && row.pillar_id === 2
      );
    expect(
      (await setUserRoleAction({ userId: 4, roleId: 4, pillarId: 2, enabled: false })).resultCode
    ).toBe(200);
    expect(link()[0]).toMatchObject({ status: "INACTIVE", is_deleted: false });
    expect(
      (await setUserRoleAction({ userId: 4, roleId: 4, pillarId: 2, enabled: true })).resultCode
    ).toBe(200);
    expect(link()[0]).toMatchObject({ status: "ACTIVE", is_deleted: false });
    // A deleted link is restored, never created again.
    Object.assign(link()[0], { is_deleted: true, status: "INACTIVE" });
    expect(
      (await setUserRoleAction({ userId: 4, roleId: 4, pillarId: 2, enabled: true })).resultCode
    ).toBe(200);
    expect(link()).toHaveLength(1);
    expect(link()[0]).toMatchObject({ status: "ACTIVE", is_deleted: false });
  });

  it("reactivates an inactive nondeleted role grant and restores its effective permissions", async () => {
    const link = getMockStore().user_role.find(
      (row) => row.user_id === 4 && row.role_id === 4 && row.pillar_id === 2
    )!;
    link.status = "INACTIVE";
    expect(
      getEffectiveGrants(4).some(
        (grant) => grant.permissionCode === "PARTICIPANT_WRITE" && grant.pillarId === 2
      )
    ).toBe(false);
    const response = await setUserRoleAction({ userId: 4, roleId: 4, pillarId: 2, enabled: true });
    expect(response.resultCode).toBe(200);
    expect(link.status).toBe("ACTIVE");
    expect(
      getEffectiveGrants(4).some(
        (grant) => grant.permissionCode === "PARTICIPANT_WRITE" && grant.pillarId === 2
      )
    ).toBe(true);
  });
});
