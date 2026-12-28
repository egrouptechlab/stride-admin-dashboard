import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { revalidatePath } from "next/cache";
import { signInAs } from "@/test/session";
const fakes = vi.hoisted(() => ({
  createRole: vi.fn(),
  updateRole: vi.fn(),
  grantRolePermission: vi.fn(),
  revokeRolePermission: vi.fn(),
}));
vi.mock("@/features/staff/api", () => ({ staffApi: fakes }));
import {
  createRoleAction,
  grantRolePermissionAction,
  revokeRolePermissionAction,
  updateRoleAction,
} from "./actions";

const ok = { resultCode: 200, success: true, message: "OK", data: null };
const refusal = {
  resultCode: 403,
  success: false,
  message: "Locked role",
  data: null,
  errorCode: "ROLE_LOCKED",
};
const updatedAt = "2026-01-01T00:00:00Z";

beforeEach(() => {
  for (const fake of Object.values(fakes)) fake.mockReset();
  for (const fake of Object.values(fakes)) fake.mockResolvedValue(ok);
  vi.mocked(revalidatePath).mockClear();
  signInAs("ian.mugo");
});

describe("role actions", () => {
  it("send each change to the API with the mapped arguments and revalidate the roles page", async () => {
    expect(
      await createRoleAction({
        code: "FIELD_AGENT",
        name: " Field agent ",
        description: "  Collects cash  ",
      })
    ).toMatchObject({ success: true, resultCode: 200 });
    expect(fakes.createRole).toHaveBeenCalledWith({
      code: "FIELD_AGENT",
      name: "Field agent",
      description: "Collects cash",
    });

    expect(
      await updateRoleAction({
        code: "FIELD_AGENT",
        name: "Field agent",
        description: "Collects cash",
        updatedAt,
      })
    ).toMatchObject({ success: true, resultCode: 200 });
    expect(fakes.updateRole).toHaveBeenCalledWith("FIELD_AGENT", {
      name: "Field agent",
      description: "Collects cash",
      updatedAt,
    });

    expect(
      await grantRolePermissionAction({ code: "FIELD_AGENT", permissionCode: "backoffice.staff.manage" })
    ).toMatchObject({ success: true, resultCode: 200 });
    expect(fakes.grantRolePermission).toHaveBeenCalledWith("FIELD_AGENT", "backoffice.staff.manage");

    expect(
      await revokeRolePermissionAction({ code: "FIELD_AGENT", permissionCode: "backoffice.staff.manage" })
    ).toMatchObject({ success: true, resultCode: 200 });
    expect(fakes.revokeRolePermission).toHaveBeenCalledWith("FIELD_AGENT", "backoffice.staff.manage");

    expect(revalidatePath).toHaveBeenCalledWith("/admin/roles");
  });

  it("refuse a user without backoffice.role.manage before asking the API", async () => {
    signInAs("samuel.kariuki");
    expect(await createRoleAction({ code: "FIELD_AGENT", name: "Field agent" })).toMatchObject({
      success: false,
      resultCode: 403,
    });
    expect(
      await updateRoleAction({ code: "FIELD_AGENT", name: "Field agent", updatedAt })
    ).toMatchObject({ success: false, resultCode: 403 });
    expect(
      await grantRolePermissionAction({ code: "FIELD_AGENT", permissionCode: "backoffice.staff.manage" })
    ).toMatchObject({ success: false, resultCode: 403 });
    expect(
      await revokeRolePermissionAction({ code: "FIELD_AGENT", permissionCode: "backoffice.staff.manage" })
    ).toMatchObject({ success: false, resultCode: 403 });
    expect(fakes.createRole).not.toHaveBeenCalled();
    expect(fakes.updateRole).not.toHaveBeenCalled();
    expect(fakes.grantRolePermission).not.toHaveBeenCalled();
    expect(fakes.revokeRolePermission).not.toHaveBeenCalled();
  });

  it("validate a new role's code before asking the API", async () => {
    expect((await createRoleAction({ code: "field agent", name: "Field agent" })).resultCode).toBe(
      422
    );
    expect((await createRoleAction({ code: "", name: "Field agent" })).resultCode).toBe(422);
    expect((await createRoleAction({ code: "A".repeat(41), name: "Field agent" })).resultCode).toBe(
      422
    );
    expect(fakes.createRole).not.toHaveBeenCalled();
  });

  it("refuse a new role with a MERCHANT_ code, which would land as a merchant role", async () => {
    const result = await createRoleAction({ code: "MERCHANT_AUDITOR", name: "Merchant auditor" });
    expect(result).toMatchObject({ success: false, resultCode: 422 });
    expect(result.fieldErrors?.code).toMatch(/merchant/i);
    expect(fakes.createRole).not.toHaveBeenCalled();
  });

  it("refuse to change a MERCHANT_ role's details or permissions before asking the API", async () => {
    const update = await updateRoleAction({
      code: "MERCHANT_ADMIN",
      name: "Merchant administrator",
      updatedAt,
    });
    expect(update).toMatchObject({ success: false, resultCode: 422 });
    expect(update.message).toMatch(/merchant/i);

    const grant = await grantRolePermissionAction({
      code: "MERCHANT_ADMIN",
      permissionCode: "backoffice.staff.manage",
    });
    expect(grant).toMatchObject({ success: false, resultCode: 422 });
    expect(grant.message).toMatch(/merchant/i);

    const revoke = await revokeRolePermissionAction({
      code: "MERCHANT_ADMIN",
      permissionCode: "merchant.user.manage",
    });
    expect(revoke).toMatchObject({ success: false, resultCode: 422 });
    expect(revoke.message).toMatch(/merchant/i);

    expect(fakes.updateRole).not.toHaveBeenCalled();
    expect(fakes.grantRolePermission).not.toHaveBeenCalled();
    expect(fakes.revokeRolePermission).not.toHaveBeenCalled();
  });

  it("validate a role update's version stamp before asking the API", async () => {
    const result = await updateRoleAction({ code: "FIELD_AGENT", name: "Field agent" });
    expect(result).toMatchObject({ resultCode: 422 });
    expect(fakes.updateRole).not.toHaveBeenCalled();
  });

  it("pass a refusal from the API through unchanged", async () => {
    fakes.createRole.mockResolvedValue(refusal);
    fakes.updateRole.mockResolvedValue(refusal);
    fakes.grantRolePermission.mockResolvedValue(refusal);
    fakes.revokeRolePermission.mockResolvedValue(refusal);
    const expected = { resultCode: 403, success: false, message: "Locked role (ROLE_LOCKED)" };
    expect(await createRoleAction({ code: "FIELD_AGENT", name: "Field agent" })).toMatchObject(
      expected
    );
    expect(await updateRoleAction({ code: "BACKOFFICE_ADMIN", name: "Admin", updatedAt })).toMatchObject(
      expected
    );
    expect(
      await grantRolePermissionAction({ code: "BACKOFFICE_ADMIN", permissionCode: "backoffice.staff.manage" })
    ).toMatchObject(expected);
    expect(
      await revokeRolePermissionAction({ code: "BACKOFFICE_ADMIN", permissionCode: "backoffice.staff.manage" })
    ).toMatchObject(expected);
  });
});
