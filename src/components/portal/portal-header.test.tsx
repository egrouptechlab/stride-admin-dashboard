import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const logoutAction = vi.fn(async (_allDevices = false) => undefined);
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/auth/actions", () => ({
  logoutAction: (allDevices?: boolean) => logoutAction(allDevices),
}));

import { NotificationsMenu } from "./notifications-menu";
import { UserMenu } from "./user-menu";

afterEach(() => {
  cleanup();
  logoutAction.mockClear();
});

const status = { pendingSubmissions: 5, newReferrals: 0, grantsAwaiting: 2, overdueReports: 1 };

describe("NotificationsMenu", () => {
  it("lists waiting work as links and counts the waiting items on the bell", () => {
    render(<NotificationsMenu status={status} />);
    // 1 overdue report + 5 submissions + 2 grants.
    const bell = screen.getByRole("button", { name: "Notifications, 8 items waiting" });
    expect(bell).toHaveTextContent("8");
    fireEvent.click(bell);
    const menu = screen.getByRole("region", { name: "Notifications" });
    expect(within(menu).getByRole("link", { name: /1 donor report overdue/ })).toHaveAttribute(
      "href",
      "/reporting"
    );
    expect(
      within(menu).getByRole("link", { name: /5 field submissions awaiting review/ })
    ).toHaveAttribute("href", "/field-submissions");
    expect(
      within(menu).getByRole("link", { name: /2 grant applications awaiting sign-off/ })
    ).toHaveAttribute("href", "/grants");
    expect(within(menu).queryByText(/referral/)).not.toBeInTheDocument();
  });

  it("colours the count red only while a report is overdue, and caps it at 99+", () => {
    const { rerender } = render(<NotificationsMenu status={status} />);
    const badge = () =>
      screen.getByRole("button", { name: /^Notifications, / }).querySelector("span")!;
    expect(badge()).toHaveClass("bg-creaw-danger");
    rerender(<NotificationsMenu status={{ ...status, overdueReports: 0 }} />);
    expect(badge()).toHaveTextContent("7");
    expect(badge()).not.toHaveClass("bg-creaw-danger");
    rerender(<NotificationsMenu status={{ ...status, pendingSubmissions: 150 }} />);
    expect(badge()).toHaveTextContent("99+");
  });

  it("clears the count after confirming Mark all read", async () => {
    render(<NotificationsMenu status={status} />);
    fireEvent.click(screen.getByRole("button", { name: "Notifications, 8 items waiting" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    const dialog = await screen.findByRole("dialog", { name: "Mark all as read?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark all read" }));
    const bell = screen.getByRole("button", { name: "Notifications" });
    expect(bell).not.toHaveTextContent(/\d/);
  });

  it("takes an opened notice off the count until more work arrives behind it", () => {
    const { rerender } = render(<NotificationsMenu status={status} />);
    fireEvent.click(screen.getByRole("button", { name: "Notifications, 8 items waiting" }));
    fireEvent.click(screen.getByRole("link", { name: /5 field submissions awaiting review/ }));
    const bell = screen.getByRole("button", { name: "Notifications, 3 items waiting" });
    expect(bell).toHaveTextContent("3");
    // Opening the overdue report leaves nothing urgent unread.
    fireEvent.click(bell);
    fireEvent.click(screen.getByRole("link", { name: /1 donor report overdue/ }));
    expect(
      screen.getByRole("button", { name: "Notifications, 2 items waiting" })
    ).toHaveTextContent("2");
    expect(
      screen.getByRole("button", { name: /^Notifications, / }).querySelector("span")
    ).not.toHaveClass("bg-creaw-danger");
    // Fewer waiting stays read; more waiting is new again.
    rerender(<NotificationsMenu status={{ ...status, pendingSubmissions: 4 }} />);
    screen.getByRole("button", { name: "Notifications, 2 items waiting" });
    rerender(<NotificationsMenu status={{ ...status, pendingSubmissions: 6 }} />);
    screen.getByRole("button", { name: "Notifications, 8 items waiting" });
  });

  it("brings notices back after Mark all read when more work arrives", async () => {
    const { rerender } = render(<NotificationsMenu status={status} />);
    fireEvent.click(screen.getByRole("button", { name: "Notifications, 8 items waiting" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    const dialog = await screen.findByRole("dialog", { name: "Mark all as read?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark all read" }));
    rerender(<NotificationsMenu status={{ ...status, grantsAwaiting: 3 }} />);
    screen.getByRole("button", { name: "Notifications, 3 items waiting" });
  });

  it("says when there is nothing waiting", () => {
    render(<NotificationsMenu />);
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("You're all caught up.")).toBeInTheDocument();
  });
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
  it("shows the role line and links the user's own activity", () => {
    render(<UserMenu user={user} canManageUsers canViewAudit />);
    expect(screen.getByText("System Administrator + Head of MERL")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Account for Judy Mwangi" }));
    expect(screen.getByRole("link", { name: "My activity" })).toHaveAttribute(
      "href",
      "/audit?userId=7"
    );
    expect(screen.getByRole("link", { name: "Users & roles" })).toHaveAttribute(
      "href",
      "/admin/users"
    );
  });

  it("hides admin links the user cannot open", () => {
    render(<UserMenu user={user} canManageUsers={false} canViewAudit={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Account for Judy Mwangi" }));
    expect(screen.queryByRole("link", { name: "Users & roles" })).not.toBeInTheDocument();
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
