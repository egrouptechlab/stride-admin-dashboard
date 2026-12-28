import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const fakes = vi.hoisted(() => ({
  createRole: vi.fn(),
  updateRole: vi.fn(),
  grantRolePermission: vi.fn(),
  revokeRolePermission: vi.fn(),
}));
vi.mock("@/features/staff/api", () => ({ staffApi: fakes }));
import { signInAs } from "@/test/session";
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
  signInAs("ian.mugo");
});

describe("role actions", () => {
  it("refuse a user without psp.role.manage before asking the API", async () => {
    signInAs("samuel.kariuki");
    expect(await createRoleAction({ code: "FIELD_AGENT", name: "Field agent" })).toMatchObject({
      success: false,
      resultCode: 403,
    });
    expect(
      await updateRoleAction({ code: "FIELD_AGENT", name: "Field agent", updatedAt })
    ).toMatchObject({ success: false, resultCode: 403 });
    expect(
      await grantRolePermissionAction({ code: "FIELD_AGENT", permissionCode: "psp.staff.manage" })
    ).toMatchObject({ success: false, resultCode: 403 });
    expect(
      await revokeRolePermissionAction({ code: "FIELD_AGENT", permissionCode: "psp.staff.manage" })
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
    expect(await updateRoleAction({ code: "PSP_ADMIN", name: "Admin", updatedAt })).toMatchObject(
      expected
    );
    expect(
      await grantRolePermissionAction({ code: "PSP_ADMIN", permissionCode: "psp.staff.manage" })
    ).toMatchObject(expected);
    expect(
      await revokeRolePermissionAction({ code: "PSP_ADMIN", permissionCode: "psp.staff.manage" })
    ).toMatchObject(expected);
  });
});
