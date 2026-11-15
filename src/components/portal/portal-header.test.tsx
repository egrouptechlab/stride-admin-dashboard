import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const { logoutAction } = vi.hoisted(() => ({
  logoutAction: vi.fn<(allDevices?: boolean) => Promise<undefined>>(async () => undefined),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/features/search/actions", () => ({ searchAction: vi.fn() }));
vi.mock("@/lib/auth/actions", () => ({
  logoutAction,
}));

import { UserMenu } from "./user-menu";

afterEach(() => {
  cleanup();
  logoutAction.mockClear();
});

const user = {
  id: 7,
  firstName: "Judy",
  lastName: "Mwangi",
  name: "Judy Mwangi",
  email: "judy@creaw.org",
  initials: "JM",
  roles: ["System Administrator", "Head of MERL"],
};

describe("UserMenu", () => {
  it("hides admin links the user cannot open", () => {
    render(<UserMenu user={user} canManageUsers={false} canViewAudit={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Account for Judy Mwangi" }));
    expect(screen.queryByRole("link", { name: "Staff accounts" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "My activity" })).not.toBeInTheDocument();
  });

  it("asks before signing out", async () => {
    render(<UserMenu user={user} canManageUsers canViewAudit />);
    fireEvent.click(screen.getByRole("button", { name: "Account for Judy Mwangi" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign out?" });
    expect(dialog).toHaveTextContent(
      "Sign out on this device or end every active session? Unsaved changes will be lost."
    );
    expect(logoutAction).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign out" }));
    expect(logoutAction).toHaveBeenCalledOnce();
    expect(logoutAction).toHaveBeenCalledWith(false);
  });

  it("can end every active session", async () => {
    render(<UserMenu user={user} canManageUsers canViewAudit />);
    fireEvent.click(screen.getByRole("button", { name: "Account for Judy Mwangi" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign out?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign out all devices" }));
    expect(logoutAction).toHaveBeenCalledWith(true);
  });
});
