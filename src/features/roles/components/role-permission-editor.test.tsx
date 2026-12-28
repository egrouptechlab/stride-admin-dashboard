import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PERMISSION_NAMES, PERMISSIONS } from "@/lib/auth/catalog";
import type { RoleOption } from "@/features/staff/model";
import { RolePermissionEditor } from "./role-permission-editor";

afterEach(cleanup);

function role(overrides: Partial<RoleOption> = {}): RoleOption {
  return {
    code: "PSP_ONBOARDING",
    name: "Onboarding",
    description: "Captures merchants and reviews their KYB",
    audience: "STAFF",
    permissions: [PERMISSIONS.merchantView, PERMISSIONS.merchantEdit],
    locked: false,
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("RolePermissionEditor", () => {
  it("shows a locked role's permissions read-only, with an explanation and no toggle controls", () => {
    const locked = role({
      code: "PSP_ADMIN",
      name: "Admin",
      locked: true,
      permissions: [PERMISSIONS.staffManage, PERMISSIONS.roleManage, PERMISSIONS.auditView],
    });
    render(<RolePermissionEditor roles={[locked]} onToggle={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Admin/ }));

    expect(screen.getByText(/can.t be edited here/i)).toBeTruthy();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    // Its granted permissions still show up, just without a control.
    expect(screen.getByText(PERMISSION_NAMES[PERMISSIONS.staffManage])).toBeTruthy();
  });

  it("shows one toggle per permission for an unlocked STAFF role, reflecting its current grants, and defers saving to onToggle", () => {
    const onToggle = vi.fn();
    const unlocked = role({
      code: "PSP_ONBOARDING",
      name: "Onboarding",
      locked: false,
      permissions: [PERMISSIONS.merchantView, PERMISSIONS.merchantEdit],
    });
    render(<RolePermissionEditor roles={[unlocked]} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: /Onboarding/ }));

    // Every permission in the catalogue gets a toggle, not just the ones the role holds.
    const switches = screen.getAllByRole("switch");
    expect(switches.length).toBeGreaterThan(unlocked.permissions.length);

    const grantedSwitch = screen.getByRole("switch", {
      name: PERMISSION_NAMES[PERMISSIONS.merchantView],
    });
    expect(grantedSwitch).toHaveAttribute("aria-checked", "true");

    const notGrantedSwitch = screen.getByRole("switch", {
      name: PERMISSION_NAMES[PERMISSIONS.staffManage],
    });
    expect(notGrantedSwitch).toHaveAttribute("aria-checked", "false");

    fireEvent.click(grantedSwitch);
    // Toggling calls back rather than saving anything itself.
    expect(onToggle).toHaveBeenCalledWith("PSP_ONBOARDING", PERMISSIONS.merchantView);
    expect(onToggle).toHaveBeenCalledTimes(1);
    // The visible state flips locally, layered over the role's actual permissions.
    expect(grantedSwitch).toHaveAttribute("aria-checked", "false");
  });

  it("excludes MERCHANT-audience roles from the editable role list", () => {
    const merchant = role({
      code: "MERCHANT_VIEWER",
      name: "Merchant viewer",
      audience: "MERCHANT",
      permissions: [],
    });
    const staff = role({ code: "PSP_ONBOARDING", name: "Onboarding", audience: "STAFF" });
    render(<RolePermissionEditor roles={[merchant, staff]} onToggle={vi.fn()} />);

    expect(screen.queryByText("Merchant viewer")).toBeNull();
    expect(screen.getByRole("button", { name: /Onboarding/ })).toBeTruthy();
  });
});
