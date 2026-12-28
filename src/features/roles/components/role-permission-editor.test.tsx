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
    code: "BACKOFFICE_ONBOARDING",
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
      code: "BACKOFFICE_ADMIN",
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
      code: "BACKOFFICE_ONBOARDING",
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
    expect(onToggle).toHaveBeenCalledWith("BACKOFFICE_ONBOARDING", PERMISSIONS.merchantView);
    expect(onToggle).toHaveBeenCalledTimes(1);
    // The visible state flips locally, layered over the role's actual permissions.
    expect(grantedSwitch).toHaveAttribute("aria-checked", "false");
  });

  it("lists MERCHANT-audience roles read-only, showing what they grant with no toggle controls", () => {
    const merchant = role({
      code: "MERCHANT_VIEWER",
      name: "Merchant viewer",
      audience: "MERCHANT",
      // A merchant role is never `locked` by identity's rule alone; it's read-only by audience.
      locked: false,
      permissions: [PERMISSIONS.merchantDashboardView],
    });
    const staff = role({ code: "BACKOFFICE_ONBOARDING", name: "Onboarding", audience: "STAFF" });
    render(<RolePermissionEditor roles={[staff, merchant]} onToggle={vi.fn()} />);

    // Still listed alongside the STAFF roles, not filtered out.
    fireEvent.click(screen.getByRole("button", { name: /Merchant viewer/ }));

    expect(screen.getByText(/This is a merchant role/i)).toBeTruthy();
    expect(screen.getByText(/can.t be edited here/i)).toBeTruthy();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Edit role/ })).toBeNull();
    // What it grants still shows, just without a control.
    expect(screen.getByText(PERMISSION_NAMES[PERMISSIONS.merchantDashboardView])).toBeTruthy();
  });

  it("keeps the draft's intended target, so a refresh that already applied it drops it rather than inverting it", () => {
    const before = role({ permissions: [PERMISSIONS.merchantView] });
    const { rerender } = render(<RolePermissionEditor roles={[before]} />);
    fireEvent.click(screen.getByRole("button", { name: /Onboarding/ }));

    fireEvent.click(
      screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.staffManage] })
    );
    const reviewBar = screen.getByRole("region", { name: "Review & save" });
    expect(within(reviewBar).getByText(/Grant/)).toBeTruthy();

    // A refresh lands showing the permission already granted server-side (e.g. the succeeded half
    // of an earlier save, or another admin's concurrent edit).
    const after = role({ permissions: [PERMISSIONS.merchantView, PERMISSIONS.staffManage] });
    rerender(<RolePermissionEditor roles={[after]} />);

    // Nothing left to save — and certainly no pending revoke in the wrong direction.
    expect(screen.queryByRole("region", { name: "Review & save" })).toBeNull();
    expect(screen.queryByText(/Revoke/)).toBeNull();
    expect(
      screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.staffManage] })
    ).toHaveAttribute("aria-checked", "true");
  });

  it("clears an earlier success notice once a later save only partly succeeds", async () => {
    fakes.grantRolePermissionAction.mockResolvedValue({ success: true, message: "OK" });
    render(<RolePermissionEditor roles={[role()]} />);
    fireEvent.click(screen.getByRole("button", { name: /Onboarding/ }));

    fireEvent.click(
      screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.staffManage] })
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByText("Permission saved")).toBeTruthy());

    fakes.grantRolePermissionAction.mockResolvedValue({
      success: false,
      message: "Could not grant the permission",
    });
    fakes.revokeRolePermissionAction.mockResolvedValue({ success: true, message: "OK" });
    fireEvent.click(screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.auditView] }));
    fireEvent.click(
      screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.merchantView] })
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.getByText("Could not grant the permission")).toBeTruthy());
    expect(screen.queryByText("Permission saved")).toBeNull();
    expect(screen.queryByText("Permissions saved")).toBeNull();
  });

  it("disables editing a role's details when identity sent no version stamp for it", () => {
    render(<RolePermissionEditor roles={[role({ updatedAt: "" })]} />);
    fireEvent.click(screen.getByRole("button", { name: /Onboarding/ }));

    expect(screen.getByRole("button", { name: /Edit role/ })).toBeDisabled();
    expect(screen.getByText(/details can.t be edited/i)).toBeTruthy();
    // Its permissions are still editable: grant and revoke send no version stamp.
    expect(screen.getAllByRole("switch").length).toBeGreaterThan(0);
  });

  it("closes the edit dialog, rather than turning it into a New role form, when the role disappears", async () => {
    const { rerender } = render(<RolePermissionEditor roles={[role()]} />);
    fireEvent.click(screen.getByRole("button", { name: /Onboarding/ }));
    fireEvent.click(screen.getByRole("button", { name: /Edit role/ }));
    expect(screen.getByText("Edit Onboarding")).toBeTruthy();

    rerender(<RolePermissionEditor roles={[role({ code: "BACKOFFICE_CBO", name: "CBO" })]} />);

    // Never a create form in its place...
    expect(screen.queryByRole("button", { name: "Create role" })).toBeNull();
    expect(screen.queryByLabelText(/^Code/)).toBeNull();
    // ...and the dialog closes.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("asks before a same-origin link navigates away from a pending draft, and only then", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const link = document.createElement("a");
    link.href = "/merchants";
    link.textContent = "Merchants";
    document.body.appendChild(link);
    // Stands in for the router: records whether the click got through, then stops jsdom from
    // attempting a real navigation.
    const reached = vi.fn((event: Event) => event.preventDefault());
    document.addEventListener("click", reached);
    try {
      render(<RolePermissionEditor roles={[role()]} />);
      fireEvent.click(screen.getByRole("button", { name: /Onboarding/ }));
      reached.mockClear();

      // Nothing pending: the link goes through untouched.
      fireEvent.click(link);
      expect(confirm).not.toHaveBeenCalled();
      expect(reached).toHaveBeenCalledTimes(1);

      fireEvent.click(
        screen.getByRole("switch", { name: PERMISSION_NAMES[PERMISSIONS.merchantView] })
      );
      reached.mockClear();

      // A modified click (new tab) is the browser's, not a navigation away: left alone.
      fireEvent.click(link, { metaKey: true });
      expect(confirm).not.toHaveBeenCalled();
      expect(reached).toHaveBeenCalledTimes(1);
      reached.mockClear();

      // Pending, and the admin cancels: the click never reaches the link's handlers.
      fireEvent.click(link);
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(reached).not.toHaveBeenCalled();

      // Pending, and the admin confirms: it goes through.
      confirm.mockReturnValue(true);
      fireEvent.click(link);
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(reached).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("click", reached);
      link.remove();
      confirm.mockRestore();
    }
  });

  it("on a partial save failure, clears the succeeded change and leaves the failed one pending with its message", async () => {
    const unlocked = role({
      code: "BACKOFFICE_ONBOARDING",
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
        code: "BACKOFFICE_ONBOARDING",
        permissionCode: PERMISSIONS.merchantView,
      });
      expect(fakes.grantRolePermissionAction).toHaveBeenCalledWith({
        code: "BACKOFFICE_ONBOARDING",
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
      code: "BACKOFFICE_ONBOARDING",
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
      code: "BACKOFFICE_ONBOARDING",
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
