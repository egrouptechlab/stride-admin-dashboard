import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PERMISSION_NAMES, PERMISSIONS } from "@/lib/auth/catalog";
import type { RoleOption } from "@/features/staff/model";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const fakes = vi.hoisted(() => ({
  grantRolePermissionAction: vi.fn(),
  revokeRolePermissionAction: vi.fn(),
}));
vi.mock("../actions", () => ({
  createRoleAction: vi.fn(),
  updateRoleAction: vi.fn(),
  grantRolePermissionAction: fakes.grantRolePermissionAction,
  revokeRolePermissionAction: fakes.revokeRolePermissionAction,
}));

const { RolePermissionEditor } = await import("./role-permission-editor");

afterEach(cleanup);
beforeEach(() => {
  fakes.grantRolePermissionAction.mockReset();
  fakes.revokeRolePermissionAction.mockReset();
});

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

  it("on a partial save failure, clears the succeeded change and leaves the failed one pending with its message", async () => {
    const unlocked = role({
      code: "PSP_ONBOARDING",
      name: "Onboarding",
      locked: false,
      permissions: [PERMISSIONS.merchantView, PERMISSIONS.merchantEdit],
    });
    fakes.revokeRolePermissionAction.mockResolvedValue({ success: true, message: "OK" });
    fakes.grantRolePermissionAction.mockResolvedValue({
      success: false,
      message: "Could not grant the permission",
    });
    render(<RolePermissionEditor roles={[unlocked]} />);
    fireEvent.click(screen.getByRole("button", { name: /Onboarding/ }));

    // Revoke an existing grant, and grant something it doesn't have.
    fireEvent.click(
      screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.merchantView] })
    );
    fireEvent.click(
      screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.staffManage] })
    );

    expect(screen.getByText("Review & save")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(fakes.revokeRolePermissionAction).toHaveBeenCalledWith({
        code: "PSP_ONBOARDING",
        permissionCode: PERMISSIONS.merchantView,
      });
      expect(fakes.grantRolePermissionAction).toHaveBeenCalledWith({
        code: "PSP_ONBOARDING",
        permissionCode: PERMISSIONS.staffManage,
      });
    });

    // The failed grant is still pending, with its own message, not a blanket "Saved".
    await waitFor(() => {
      expect(screen.getByText("Could not grant the permission")).toBeTruthy();
    });
    expect(screen.queryByText(/^Saved$/)).toBeNull();
    expect(screen.queryByText(/all changes saved/i)).toBeNull();
    // The succeeded revoke no longer shows as a pending change (it's still listed further down,
    // among every permission's own toggle, just no longer in the Review & save bar).
    const reviewBar = screen.getByRole("region", { name: "Review & save" });
    expect(
      within(reviewBar).queryByText(new RegExp(PERMISSION_NAMES[PERMISSIONS.merchantView]))
    ).toBeNull();
    expect(
      within(reviewBar).getByText(new RegExp(PERMISSION_NAMES[PERMISSIONS.staffManage]))
    ).toBeTruthy();
    // Its local flip is cleared, so the switch falls back to the role's `permissions` prop; a
    // real app's `router.refresh()` (mocked here as a no-op) is what brings fresh props showing
    // the revoke actually took effect.
    const revokedSwitch = screen.getByRole("switch", {
      name: PERMISSION_NAMES[PERMISSIONS.merchantView],
    });
    expect(revokedSwitch).toHaveAttribute("aria-checked", "true");
  });

  it("discards every pending toggle without calling any action", () => {
    const unlocked = role({
      code: "PSP_ONBOARDING",
      name: "Onboarding",
      locked: false,
      permissions: [PERMISSIONS.merchantView, PERMISSIONS.merchantEdit],
    });
    render(<RolePermissionEditor roles={[unlocked]} />);
    fireEvent.click(screen.getByRole("button", { name: /Onboarding/ }));

    const grantedSwitch = screen.getByRole("switch", {
      name: PERMISSION_NAMES[PERMISSIONS.merchantView],
    });
    fireEvent.click(grantedSwitch);
    expect(screen.getByText("Review & save")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));

    expect(screen.queryByText("Review & save")).toBeNull();
    expect(fakes.grantRolePermissionAction).not.toHaveBeenCalled();
    expect(fakes.revokeRolePermissionAction).not.toHaveBeenCalled();
    expect(
      screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.merchantView] })
    ).toHaveAttribute("aria-checked", "true");
  });

  it("guards against navigating away only while a draft is pending", () => {
    const unlocked = role({
      code: "PSP_ONBOARDING",
      name: "Onboarding",
      locked: false,
      permissions: [PERMISSIONS.merchantView, PERMISSIONS.merchantEdit],
    });
    render(<RolePermissionEditor roles={[unlocked]} />);
    fireEvent.click(screen.getByRole("button", { name: /Onboarding/ }));

    const before = new Event("beforeunload", { cancelable: true });
    const beforeSpy = vi.spyOn(before, "preventDefault");
    window.dispatchEvent(before);
    expect(beforeSpy).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.merchantView] })
    );

    const during = new Event("beforeunload", { cancelable: true });
    const duringSpy = vi.spyOn(during, "preventDefault");
    window.dispatchEvent(during);
    expect(duringSpy).toHaveBeenCalled();
  });
});
