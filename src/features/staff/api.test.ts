import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import type { ApiClient } from "@/lib/api/client";
import { createStaffApi } from "./api";

type RequestMock = (
  req: unknown,
  schema: { parse: (value: unknown) => unknown }
) => Promise<unknown>;

const roleBody = {
  code: "STAFF_ADMIN",
  name: "Administrator",
  description: "Runs the back office",
  audience: "STAFF",
  permissions: ["backoffice.staff.manage"],
  locked: false,
  updated_at: "2026-12-28T09:00:00Z",
};

const answering = (data: unknown) =>
  vi.fn<RequestMock>(async (_req, schema) =>
    schema.parse({ resultCode: 200, success: true, message: "OK", data })
  );

const clientWith = (request: ReturnType<typeof answering>) => ({ request }) as unknown as ApiClient;

describe("staff api roles", () => {
  it("maps locked and the version stamp onto each role", async () => {
    const request = answering([roleBody]);
    const roles = await createStaffApi(clientWith(request), "token").roles();
    expect(roles).toEqual([
      {
        code: "STAFF_ADMIN",
        name: "Administrator",
        description: "Runs the back office",
        audience: "STAFF",
        permissions: ["backoffice.staff.manage"],
        locked: false,
        updatedAt: "2026-12-28T09:00:00Z",
      },
    ]);
  });
});

describe("staff api role writes", () => {
  it("creates a role with POST /roles", async () => {
    const request = answering(roleBody);
    const api = createStaffApi(clientWith(request), "token");
    const reply = await api.createRole({
      code: "STAFF_ADMIN",
      name: "Administrator",
      description: "Runs the back office",
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/roles",
        routeTemplate: "/roles",
        token: "token",
        body: { code: "STAFF_ADMIN", name: "Administrator", description: "Runs the back office" },
        idempotencyKey: expect.any(String),
      }),
      expect.anything()
    );
    expect(reply.data).toMatchObject({ code: "STAFF_ADMIN", locked: false });
  });

  it("edits a role with PATCH /roles/:code, sending back the version it loaded", async () => {
    const request = answering(roleBody);
    const api = createStaffApi(clientWith(request), "token");
    await api.updateRole("STAFF_ADMIN", {
      name: "Administrator",
      description: "Runs the back office",
      updatedAt: "2026-12-28T09:00:00Z",
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "PATCH",
        path: "/roles/STAFF_ADMIN",
        routeTemplate: "/roles/:code",
        token: "token",
        body: {
          name: "Administrator",
          description: "Runs the back office",
          updated_at: "2026-12-28T09:00:00Z",
        },
        idempotencyKey: expect.any(String),
      }),
      expect.anything()
    );
  });

  it("grants a permission with POST /roles/:code/permissions", async () => {
    const request = answering(roleBody);
    const api = createStaffApi(clientWith(request), "token");
    await api.grantRolePermission("STAFF_ADMIN", "backoffice.staff.manage");
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/roles/STAFF_ADMIN/permissions",
        routeTemplate: "/roles/:code/permissions",
        token: "token",
        body: { permission_code: "backoffice.staff.manage" },
        idempotencyKey: expect.any(String),
      }),
      expect.anything()
    );
  });

  it("revokes a permission with DELETE /roles/:code/permissions/:permissionCode", async () => {
    const request = answering(roleBody);
    const api = createStaffApi(clientWith(request), "token");
    await api.revokeRolePermission("STAFF_ADMIN", "backoffice.staff.manage");
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "DELETE",
        path: "/roles/STAFF_ADMIN/permissions/backoffice.staff.manage",
        routeTemplate: "/roles/:code/permissions/:permissionCode",
        token: "token",
        idempotencyKey: expect.any(String),
      }),
      expect.anything()
    );
  });
});
