import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MerchantProfile } from "../../model";
import type { AccessList, MerchantUserView } from "../../setup-model";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const fakes = vi.hoisted(() => ({ merchantUserAction: vi.fn() }));
vi.mock("../../setup-actions", () => ({
  createMerchantUserAction: vi.fn(),
  updateUserAction: vi.fn(),
  merchantUserAction: fakes.merchantUserAction,
}));

const { UsersTab } = await import("./users-tab");

afterEach(cleanup);

const profile = { id: 1, tradingName: "Acme" } as MerchantProfile;

function user(overrides: Partial<MerchantUserView> = {}): MerchantUserView {
  return {
    id: 1,
    userAccountId: 10,
    username: "amani.juma",
    name: "Amani Juma",
    email: "amani@acme.test",
    phone: null,
    jobTitle: null,
    status: "ACTIVE",
    statusDescription: null,
    accountStatus: "ACTIVE",
    accountStatusDescription: null,
    portalAccessStatus: null,
    portalAccessStatusDescription: null,
    locked: false,
    passwordChangeRequired: false,
    owner: false,
    roles: ["MERCHANT_ADMIN"],
    permissions: [],
    createdBy: null,
    createdAt: "2026-12-01T08:00:00Z",
    updatedAt: "2026-12-01T08:00:00Z",
    ...overrides,
  };
}

const usersList = (items: MerchantUserView[]): AccessList<MerchantUserView> => ({
  items,
  roles: [],
  total: items.length,
});

describe("UsersTab: Portal access column and action", () => {
  it("renders the three portal access states", () => {
    render(
      <UsersTab
        profile={profile}
        users={usersList([
          user({ id: 1, name: "Nia Not Granted", portalAccessStatus: null }),
          user({ id: 2, name: "Alex Allowed", portalAccessStatus: "ACTIVE" }),
          user({ id: 3, name: "Blake Blocked", portalAccessStatus: "BLOCKED" }),
        ])}
        canEdit={false}
        identityMode
        onDone={vi.fn()}
      />
    );
    expect(screen.getByText("Not granted")).toBeTruthy();
    expect(screen.getByText("Allowed")).toBeTruthy();
    expect(screen.getByText("Blocked")).toBeTruthy();
  });

  it("hides the column and action when not in identity mode, since the endpoint doesn't exist on the BFF", async () => {
    render(
      <UsersTab
        profile={profile}
        users={usersList([user({ portalAccessStatus: "ACTIVE" })])}
        canEdit
        onDone={vi.fn()}
      />
    );
    expect(screen.queryByText("Portal access")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Actions for Amani Juma" }));
    expect(
      await screen.findByRole("menuitem", { name: "Change roles" })
    ).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Block portal access" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Grant portal access" })).toBeNull();
  });

  it("blocks portal access with a reason, warning it affects every merchant", async () => {
    fakes.merchantUserAction.mockResolvedValue({
      success: true,
      message: "Portal access blocked for Amani Juma",
    });
    const onDone = vi.fn();
    render(
      <UsersTab
        profile={profile}
        users={usersList([user({ portalAccessStatus: "ACTIVE" })])}
        canEdit
        identityMode
        onDone={onDone}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Actions for Amani Juma" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Block portal access" }));
    expect(await screen.findByText(/every merchant/)).toBeTruthy();
    const textarea = screen.getByPlaceholderText("Recorded on the user and in the audit log");
    fireEvent.change(textarea, { target: { value: "Lost device" } });
    fireEvent.click(screen.getByRole("button", { name: "Block portal access" }));
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith("Portal access blocked for Amani Juma")
    );
    expect(fakes.merchantUserAction).toHaveBeenCalledWith(
      expect.objectContaining({
        merchantId: 1,
        userId: 1,
        action: "BLOCK_PORTAL_ACCESS",
        reason: "Lost device",
      })
    );
  });

  it("grants portal access with a reason when it was never granted or was blocked", async () => {
    fakes.merchantUserAction.mockResolvedValue({
      success: true,
      message: "Portal access granted to Amani Juma",
    });
    const onDone = vi.fn();
    render(
      <UsersTab
        profile={profile}
        users={usersList([user({ portalAccessStatus: "BLOCKED" })])}
        canEdit
        identityMode
        onDone={onDone}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Actions for Amani Juma" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Grant portal access" }));
    const textarea = await screen.findByPlaceholderText(
      "Recorded on the user and in the audit log"
    );
    fireEvent.change(textarea, { target: { value: "Verified owner" } });
    fireEvent.click(screen.getByRole("button", { name: "Grant portal access" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Portal access granted to Amani Juma"));
    expect(fakes.merchantUserAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: "GRANT_PORTAL_ACCESS", reason: "Verified owner" })
    );
  });
});
