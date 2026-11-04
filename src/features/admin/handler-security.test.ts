import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "@/lib/mock-api/handlers";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import type { ApiRouteTemplate } from "@/lib/api/transport";

const request = (
  userId: number,
  method: "GET" | "POST" | "PATCH",
  path: string,
  routeTemplate: ApiRouteTemplate,
  body?: unknown,
  query?: Record<string, string>
) =>
  handleMockRequest({
    method,
    path,
    routeTemplate,
    body,
    query,
    token: issueMockToken(userId),
    correlationId: "admin-security",
  });
beforeEach(() => resetMockStore());

describe("direct admin handler requests", () => {
  it("blocks forged scope changes, built-in role links and self lockout", async () => {
    const store = getMockStore();
    expect(
      (await request(1, "PATCH", "/admin/users/1", "/admin/users/:id", { is_deleted: true }))
        .resultCode
    ).toBe(403);
    expect(
      (
        await request(1, "PATCH", "/admin/role-assignments/1", "/admin/role-assignments/:id", {
          user_id: 4,
          role_id: 1,
          pillar_id: null,
        })
      ).resultCode
    ).toBe(422);
    // A link's PATCH takes only `status`; deleting and restoring have their own routes.
    expect(
      (
        await request(1, "PATCH", "/admin/permission-grants/1", "/admin/permission-grants/:id", {
          is_deleted: true,
        })
      ).resultCode
    ).toBe(422);
    expect(
      (
        await request(1, "PATCH", "/admin/permission-grants/1", "/admin/permission-grants/:id", {
          status: "INACTIVE",
        })
      ).resultCode
    ).toBe(403);
    // The old `?table=` selectors are gone.
    expect(
      (
        await request(
          1,
          "POST",
          "/admin/users",
          "/admin/users",
          { user_id: 4, role_id: 1 },
          {
            table: "user_role",
          }
        )
      ).resultCode
    ).toBe(422);
    expect(
      (
        await request(1, "POST", "/admin/roles", "/admin/roles", {
          code: "SUPER",
          name: "Super",
          is_system_role: true,
        })
      ).resultCode
    ).toBe(422);
    expect(store.user[0].is_deleted).toBe(false);
  });

  it("cannot assign a role whose effective permissions exceed the actor's global grants", async () => {
    const store = getMockStore();
    store.user[12].status = "ACTIVE";
    store.role.push({
      ...store.role[2],
      id: 100,
      code: "ROLE_ASSIGNER",
      name: "Role assigner",
      is_system_role: false,
    });
    const manage = store.permission.find((row) => row.code === "USER_WRITE")!;
    store.role_permission.push({
      ...store.role_permission[0],
      id: 10000,
      role_id: 100,
      permission_id: manage.id,
    });
    store.user_role.push({
      ...store.user_role[0],
      id: 10000,
      user_id: 13,
      role_id: 100,
      pillar_id: null,
    });
    // A built-in System Administrator has every active permission even if its
    // explicit link table is incomplete after a new permission is created.
    store.role_permission
      .filter((row) => row.role_id === 1 && row.permission_id !== manage.id)
      .forEach((row) => {
        row.is_deleted = true;
      });
    store.permission.push({
      ...store.permission[0],
      id: 10000,
      code: "FUTURE_ADMIN_GRANT",
      name: "Future grant",
    });
    const response = await request(
      13,
      "POST",
      "/admin/role-assignments",
      "/admin/role-assignments",
      {
        user_id: 4,
        role_id: 1,
        pillar_id: null,
      }
    );
    expect(response.resultCode).toBe(403);
    expect(store.user_role.some((row) => row.user_id === 4 && row.role_id === 1)).toBe(false);
  });

  it("applies privilege checks when reactivating old grants", async () => {
    const store = getMockStore();
    store.user[12].status = "ACTIVE";
    store.role.push({
      ...store.role[2],
      id: 100,
      code: "LIMITED_MANAGER",
      name: "Limited manager",
      is_system_role: false,
    });
    const roleManage = store.permission.find((row) => row.code === "USER_WRITE")!;
    const permissionManage = store.permission.find((row) => row.code === "USER_WRITE")!;
    const auditView = store.permission.find((row) => row.code === "AUDIT_READ")!;
    store.role_permission.push({
      ...store.role_permission[0],
      id: 10000,
      role_id: 100,
      permission_id: roleManage.id,
    });
    store.role_permission.push({
      ...store.role_permission[0],
      id: 10001,
      role_id: 100,
      permission_id: permissionManage.id,
    });
    store.user_role.push({
      ...store.user_role[0],
      id: 10000,
      user_id: 13,
      role_id: 100,
      pillar_id: null,
    });
    store.user_role.push({
      ...store.user_role[0],
      id: 10001,
      user_id: 4,
      role_id: 1,
      pillar_id: null,
      is_deleted: true,
    });
    store.role_permission.push({
      ...store.role_permission[0],
      id: 10002,
      role_id: 3,
      permission_id: auditView.id,
      status: "INACTIVE",
    });

    // Restoring a deleted link that is still ACTIVE switches it back on.
    const roleResponse = await request(
      13,
      "POST",
      "/admin/role-assignments/10001/restore",
      "/admin/role-assignments/:id/restore"
    );
    const permissionResponse = await request(
      13,
      "PATCH",
      "/admin/permission-grants/10002",
      "/admin/permission-grants/:id",
      { status: "ACTIVE" }
    );

    expect(roleResponse.resultCode).toBe(403);
    expect(permissionResponse.resultCode).toBe(403);
    expect(store.user_role.find((row) => row.id === 10001)?.is_deleted).toBe(true);
    expect(store.role_permission.find((row) => row.id === 10002)?.status).toBe("INACTIVE");
  });

  it("rejects activating an inactive role whose assigned users would gain permissions the actor lacks", async () => {
    const store = getMockStore();
    store.user[12].status = "ACTIVE";
    const manage = store.permission.find((row) => row.code === "USER_WRITE")!;
    const audit = store.permission.find((row) => row.code === "AUDIT_READ")!;
    store.role.push({
      ...store.role[2],
      id: 100,
      code: "LIMITED_MANAGER",
      name: "Limited manager",
      is_system_role: false,
    });
    store.role_permission.push({
      ...store.role_permission[0],
      id: 10000,
      role_id: 100,
      permission_id: manage.id,
    });
    store.user_role.push({
      ...store.user_role[0],
      id: 10000,
      user_id: 13,
      role_id: 100,
      pillar_id: null,
    });
    store.role.push({
      ...store.role[2],
      id: 101,
      code: "DORMANT_AUDITOR",
      name: "Dormant auditor",
      status: "INACTIVE",
      is_system_role: false,
    });
    store.role_permission.push({
      ...store.role_permission[0],
      id: 10001,
      role_id: 101,
      permission_id: audit.id,
    });
    store.user_role.push({
      ...store.user_role[0],
      id: 10001,
      user_id: 4,
      role_id: 101,
      pillar_id: null,
    });

    const response = await request(13, "PATCH", "/admin/roles/101", "/admin/roles/:id", {
      status: "ACTIVE",
    });
    expect(response.resultCode).toBe(403);
    expect(store.role.find((row) => row.id === 101)?.status).toBe("INACTIVE");
  });

  it("rejects activating a user with dormant grants beyond the actor's scope", async () => {
    const store = getMockStore();
    store.user[12].status = "ACTIVE";
    const manage = store.permission.find((row) => row.code === "USER_WRITE")!;
    store.role.push({
      ...store.role[2],
      id: 100,
      code: "USER_OPERATOR",
      name: "User operator",
      is_system_role: false,
    });
    store.role_permission.push({
      ...store.role_permission[0],
      id: 10000,
      role_id: 100,
      permission_id: manage.id,
    });
    store.user_role.push({
      ...store.user_role[0],
      id: 10000,
      user_id: 13,
      role_id: 100,
      pillar_id: null,
    });
    store.user[3].status = "INACTIVE";
    store.user_role.push({
      ...store.user_role[0],
      id: 10001,
      user_id: 4,
      role_id: 1,
      pillar_id: null,
    });

    const response = await request(13, "PATCH", "/admin/users/4", "/admin/users/:id", {
      status: "ACTIVE",
    });
    expect(response.resultCode).toBe(403);
    expect(store.user[3].status).toBe("INACTIVE");
  });

  it("requires a surviving global permission-management grant after a link is revoked", async () => {
    const store = getMockStore();
    store.user[12].status = "ACTIVE";
    const manage = store.permission.find((row) => row.code === "USER_WRITE")!;
    store.role.push({
      ...store.role[2],
      id: 100,
      code: "PERMISSION_OPERATOR",
      name: "Permission operator",
      is_system_role: false,
    });
    store.role_permission.push({
      ...store.role_permission[0],
      id: 10000,
      role_id: 100,
      permission_id: manage.id,
    });
    store.user_role.push({
      ...store.user_role[0],
      id: 10000,
      user_id: 13,
      role_id: 100,
      pillar_id: null,
    });
    store.user_role.push({
      ...store.user_role[0],
      id: 10001,
      user_id: 13,
      role_id: 100,
      pillar_id: 2,
    });

    const response = await request(
      13,
      "PATCH",
      "/admin/permission-grants/10000",
      "/admin/permission-grants/:id",
      { status: "INACTIVE" }
    );
    expect(response.resultCode).toBe(403);
    expect(store.role_permission.find((row) => row.id === 10000)?.status).toBe("ACTIVE");
  });
});
