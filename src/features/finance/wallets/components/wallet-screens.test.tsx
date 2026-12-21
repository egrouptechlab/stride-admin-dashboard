import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { chooseOption } from "@/test/searchable-select";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("../actions", () => ({
  approveAllocationAction: vi.fn(),
  rejectAllocationAction: vi.fn(),
  openWalletAction: vi.fn(),
  proposeAllocationAction: vi.fn(),
  returnBudgetAction: vi.fn(),
  changeWalletStatusAction: vi.fn(),
}));

import { AllocationsPanel, type AllocationFilters } from "./allocations-panel";
import { WalletRegister, type WalletFilters } from "./wallet-register";
import type { Wallet, WalletAllocation, WalletBalance } from "../model";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  push.mockClear();
});

const wallet: Wallet = {
  walletId: "11111111-1111-4111-8111-111111111111",
  ownerId: "operations",
  currency: "KES",
  purposeCode: "EVENTS",
  displayName: "Events",
  status: "ACTIVE",
  statusDescription: null,
  createdAt: "2026-12-19T08:00:00",
};
const balance: WalletBalance = {
  walletId: wallet.walletId,
  currency: "KES",
  available: "79980.00",
  reserved: "20020.00",
  balanceAsOf: null,
};
const page = (records: Wallet[]) => ({
  records,
  pageNumber: 0,
  pageSize: 25,
  totalRecords: records.length,
  totalPages: 1,
});

describe("wallet register", () => {
  it("shows each wallet's available and reserved budget and opens it on click", () => {
    render(
      <WalletRegister
        data={page([wallet])}
        balances={{ [wallet.walletId]: balance }}
        filters={{ page: 1, pageSize: 25 }}
        can={{ open: true }}
      />
    );
    const row = screen.getByRole("row", { name: /Events/ });
    expect(within(row).getByText("KES 79,980")).toBeTruthy();
    expect(within(row).getByText("KES 20,020")).toBeTruthy();
    expect(within(row).getByText("Active")).toBeTruthy();
    fireEvent.click(row);
    expect(push).toHaveBeenCalledWith(`/finance/wallets/${wallet.walletId}`);
  });

  it("shows a dash, not a made-up figure, for a balance that couldn't be read", () => {
    render(
      <WalletRegister
        data={page([wallet])}
        balances={{}}
        filters={{ page: 1, pageSize: 25 }}
        can={{ open: false }}
      />
    );
    expect(screen.queryByText(/KES/)).toBeNull();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("offers Open wallet only to those who may, and explains an empty register", () => {
    const { rerender } = render(
      <WalletRegister
        data={page([])}
        balances={{}}
        filters={{ page: 1, pageSize: 25 }}
        can={{ open: true }}
      />
    );
    expect(screen.getByText("No wallets yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Open wallet/ })).toBeTruthy();
    rerender(
      <WalletRegister
        data={page([])}
        balances={{}}
        filters={{ status: "CLOSED", page: 1, pageSize: 25 }}
        can={{ open: false }}
      />
    );
    expect(screen.getByText("No wallets match these filters.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Open wallet/ })).toBeNull();
  });
});

describe("wallet register filters and paging", () => {
  const register = (filters: Partial<WalletFilters> = {}, totalRecords = 60) =>
    render(
      <WalletRegister
        data={{ ...page([wallet]), totalRecords }}
        balances={{}}
        filters={{ page: 1, pageSize: 25, ...filters }}
        can={{ open: false }}
      />
    );

  it("puts a typed department and currency in the address once typing pauses, keeping both", () => {
    vi.useFakeTimers();
    register({ status: "ACTIVE" });
    fireEvent.change(screen.getByLabelText("Department:"), { target: { value: "ops" } });
    expect(push).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(500));
    expect(push).toHaveBeenLastCalledWith("/finance/wallets?status=ACTIVE&department=ops");
    fireEvent.change(screen.getByLabelText("Currency:"), { target: { value: "k3es" } });
    act(() => vi.advanceTimersByTime(500));
    expect(push).toHaveBeenLastCalledWith(
      "/finance/wallets?status=ACTIVE&department=ops&currency=KES"
    );
  });

  it("clears a typed filter when the address drops it", () => {
    const { rerender } = register({ department: "ops" });
    expect(screen.getByDisplayValue("ops")).toBeTruthy();
    rerender(
      <WalletRegister
        data={page([wallet])}
        balances={{}}
        filters={{ page: 1, pageSize: 25 }}
        can={{ open: false }}
      />
    );
    expect(screen.queryByDisplayValue("ops")).toBeNull();
  });

  it("keeps the filters when the page turns", () => {
    register({ purpose: "EVENTS" });
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(push).toHaveBeenLastCalledWith("/finance/wallets?purpose=EVENTS&page=2");
  });
});

describe("allocations panel", () => {
  const allocation = (extra: Partial<WalletAllocation>): WalletAllocation => ({
    allocationId: "22222222-2222-4222-8222-222222222222",
    walletId: wallet.walletId,
    kind: "ALLOCATION",
    status: "PENDING_APPROVAL",
    reference: "ref-1",
    amount: "50000.00",
    currency: "KES",
    reason: "Q1 budget",
    proposedBy: 7,
    approvedBy: null,
    rejectedBy: null,
    rejectionReason: null,
    createdAt: "2026-12-19T08:00:00",
    decidedAt: null,
    ...extra,
  });
  const panel = (
    rows: WalletAllocation[],
    selfId: number,
    filters: Partial<AllocationFilters> = {},
    totalRecords = rows.length
  ) =>
    render(
      <AllocationsPanel
        wallet={wallet}
        data={{ records: rows, pageNumber: 0, pageSize: 25, totalRecords, totalPages: 1 }}
        filters={{ page: 1, pageSize: 25, ...filters }}
        selfId={selfId}
        can={{ approve: true, reject: true }}
      />
    );

  it("tells the proposer they can't decide their own allocation, and offers no Approve", async () => {
    panel([allocation({})], 7);
    expect(screen.getByText("You made this; another person must decide.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /allocation of KES 50,000/ }));
    expect(screen.queryByRole("menuitem", { name: "Approve" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Reject" })).toBeTruthy();
  });

  it("offers a second person Approve, and restates the amount before they confirm", async () => {
    panel([allocation({})], 8);
    fireEvent.click(screen.getByRole("button", { name: /allocation of KES 50,000/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Approve this allocation to Events?")).toBeTruthy();
    expect(within(dialog).getByText("KES 50,000")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Approve allocation" })).toBeTruthy();
  });

  it("shows a return as money leaving the budget, and a decided allocation with no actions", () => {
    panel(
      [
        allocation({
          allocationId: "r",
          kind: "RETURN",
          status: "APPROVED",
          approvedBy: 7,
          amount: "10000.00",
        }),
        allocation({ allocationId: "a", status: "APPROVED", approvedBy: 8 }),
      ],
      7
    );
    expect(screen.getByText("−KES 10,000")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /allocation of/ })).toBeNull();
  });

  it("explains an empty history, and an empty match differently", () => {
    panel([], 7);
    expect(screen.getByText("No allocations yet.")).toBeTruthy();
    cleanup();
    panel([], 7, { status: "REJECTED" });
    expect(screen.getByText("No allocations match these filters.")).toBeTruthy();
  });

  it("pages past the newest ones with the filters kept, so an old pending one is reachable", () => {
    panel([allocation({})], 8, { status: "PENDING_APPROVAL" }, 60);
    expect(screen.getByText("1–25 of 60")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(push).toHaveBeenLastCalledWith(
      `/finance/wallets/${wallet.walletId}?tab=allocations&status=PENDING_APPROVAL&page=2`
    );
  });

  it("carries a new page size into the address", async () => {
    panel([allocation({})], 8, {}, 60);
    await chooseOption("Rows per page", "50", "50 / page");
    expect(push).toHaveBeenLastCalledWith(
      `/finance/wallets/${wallet.walletId}?tab=allocations&size=50`
    );
  });
});
