import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ControlsUnavailable, ControlsView } from "./controls-view";
import { AccountsRegister } from "./accounts-register";
import { EntriesRegister } from "./entries-register";
import {
  defaultAccountsQuery,
  defaultEntriesQuery,
  type AccountRow,
  type EntryRow,
  type LedgerControls,
} from "../model";

const refresh = vi.hoisted(() => vi.fn());
const loadAccounts = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));
vi.mock("../actions", () => ({ loadEntriesAction: vi.fn(), loadAccountsAction: loadAccounts }));
vi.mock("../export-actions", () => ({
  exportAccountsAction: vi.fn(),
  exportEntriesAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  refresh.mockClear();
  loadAccounts.mockReset();
});

describe("ledger account filters", () => {
  it("shows unknown figures rather than zero when the report is unavailable", () => {
    render(
      <AccountsRegister
        initial={null}
        initialError={{
          endpoint: "GET /reports/accounts",
          status: null,
          message: "Unavailable",
          body: null,
        }}
        initialQuery={defaultAccountsQuery()}
        canExport={false}
      />
    );
    const figures = within(screen.getByRole("region", { name: "Ledger accounts figures" }));
    expect(figures.getAllByText("—")).toHaveLength(4);
  });

  it("distinguishes all matching accounts from page-only figures", () => {
    const account: AccountRow = {
      accountId: 1,
      accountName: "Example",
      accountType: "PAYOUT_FLOAT",
      ownerType: "ORGANISATION",
      ownerRef: "42",
      currency: "KES",
      balanceIncreasesOn: "DEBIT",
      balance: "1.00",
      status: "ACTIVE",
      updatedAt: null,
    };
    render(
      <AccountsRegister
        initial={{
          records: [account, { ...account, accountId: 2, status: "FROZEN", currency: "USD" }],
          pageNumber: 0,
          pageSize: 10,
          totalRecords: 31,
          totalPages: 4,
        }}
        initialError={null}
        initialQuery={defaultAccountsQuery()}
        canExport={false}
      />
    );
    const figures = within(screen.getByRole("region", { name: "Ledger accounts figures" }));
    expect(
      figures.getByText("Ledger accounts").parentElement?.nextElementSibling?.textContent
    ).toContain("31");
    expect(figures.getByText("Active").parentElement?.nextElementSibling?.textContent).toContain(
      "1"
    );
    expect(figures.getByText("Frozen").parentElement?.nextElementSibling?.textContent).toContain(
      "1"
    );
    expect(
      figures.getByText("Currencies").parentElement?.nextElementSibling?.textContent
    ).toContain("2");
    expect(figures.getAllByText("This page")).toHaveLength(3);
  });

  it("shows owner names with the reference, falls back to the reference, and reads the sandbox side", () => {
    const account: AccountRow = {
      accountId: 1,
      accountName: "Example",
      accountType: "PAYOUT_FLOAT",
      ownerType: "ORGANISATION",
      ownerRef: "4",
      ownerName: "Acme Payments Ltd",
      currency: "KES",
      balanceIncreasesOn: "Debit",
      balance: "1.00",
      status: "ACTIVE",
      updatedAt: null,
      lastEntryAt: null,
      entryCount: null,
    };
    render(
      <AccountsRegister
        initial={{
          records: [
            account,
            {
              ...account,
              accountId: 2,
              ownerRef: "9",
              ownerName: null,
              balanceIncreasesOn: "Credit",
            },
          ],
          pageNumber: 0,
          pageSize: 10,
          totalRecords: 2,
          totalPages: 1,
        }}
        initialError={null}
        initialQuery={defaultAccountsQuery()}
        canExport={false}
      />
    );
    expect(screen.getAllByText("Acme Payments Ltd").length).toBeGreaterThan(0);
    expect(screen.getAllByText("#4").length).toBeGreaterThan(0);
    expect(screen.getAllByText("9").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Debit").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Credit").length).toBeGreaterThan(0);
  });

  it("keeps owner and currency filters inline and preserves them when changing a filter", async () => {
    const page = { records: [], pageNumber: 0, pageSize: 10, totalRecords: 0, totalPages: 0 };
    loadAccounts.mockResolvedValue({ success: true, data: page });
    render(
      <AccountsRegister
        initial={page}
        initialError={null}
        initialQuery={{
          ...defaultAccountsQuery(),
          page: 3,
          ownerType: "ORGANISATION",
          currency: "KES",
        }}
        canExport={false}
      />
    );

    expect(screen.queryByRole("button", { name: /More filters/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Owner" })).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Currency"), { target: { value: "USD" } });
    await waitFor(() =>
      expect(loadAccounts).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 1,
          ownerType: "ORGANISATION",
          currency: "USD",
        })
      )
    );
  });
});

describe("ledger control figures", () => {
  it("counts each kind of break without treating a balanced currency as a break", () => {
    const data: LedgerControls = {
      healthy: false,
      checkedAt: "2026-12-08T10:00:00Z",
      trialBalance: [
        { currency: "KES", debitSide: "100.00", creditSide: "100.00", difference: "0.00" },
        { currency: "USD", debitSide: "50.01", creditSide: "50.00", difference: "0.01" },
      ],
      unbalancedEntries: [
        {
          journalEntryId: 1,
          entryType: "PAYOUT_RESERVE",
          currency: "KES",
          totalDebit: "50.00",
          totalCredit: "40.00",
          createdAt: null,
        },
      ],
      balanceMismatches: [],
      reservedMismatches: [],
    };

    render(<ControlsView data={data} />);

    const checks = within(screen.getByRole("region", { name: "Control checks" }));
    expect(checks.getByRole("link", { name: /Trial balance/ }).textContent).toContain(
      "1 exception"
    );
    expect(checks.getByRole("link", { name: /Journal entries/ }).textContent).toContain(
      "1 exception"
    );
    expect(checks.getByRole("link", { name: /Account balances/ }).textContent).toContain(
      "0 exceptions"
    );
    expect(checks.getByRole("link", { name: /Trial balance/ }).getAttribute("href")).toBe(
      "#trial-balance"
    );
    expect(screen.getByText("Action required: 2 breaks")).toBeTruthy();
    expect(
      within(screen.getByRole("table", { name: "Trial balance" })).getByText("USD 0.01")
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "JE-1" }).getAttribute("href")).toContain(
      "/finance/entries/"
    );
    expect(
      document
        .getElementById("entry-checks")
        ?.compareDocumentPosition(document.getElementById("account-checks")!)
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows a clear state, and refreshes the report on request", () => {
    render(
      <ControlsView
        data={{
          healthy: true,
          checkedAt: "2026-12-08T10:00:00Z",
          trialBalance: [
            { currency: "KES", debitSide: "100.00", creditSide: "100.00", difference: "0.00" },
          ],
          unbalancedEntries: [],
          balanceMismatches: [],
          reservedMismatches: [],
        }}
      />
    );
    expect(screen.getByText("Books balanced")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Trial balance/ }).textContent).toContain(
      "1 currency checked"
    );
    expect(screen.getAllByText("0 exceptions")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Refresh checks" }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does not claim currencies were checked when there are no ledger accounts", () => {
    render(
      <ControlsView
        data={{
          healthy: true,
          checkedAt: "2026-12-08T10:00:00Z",
          trialBalance: [],
          unbalancedEntries: [],
          balanceMismatches: [],
          reservedMismatches: [],
        }}
      />
    );
    expect(screen.getByText("No ledger accounts")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Trial balance/ }).textContent).toContain("No data");
    expect(screen.getAllByText("No ledger accounts to check yet.")).toHaveLength(2);
  });

  it("offers a retry when the report cannot be read", () => {
    render(
      <ControlsUnavailable
        error={{
          endpoint: "GET /reports/controls",
          status: null,
          message: "Unavailable",
          body: null,
        }}
      />
    );
    expect(screen.getByText("Unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("searches and pages each report independently without hiding other exceptions", () => {
    const data: LedgerControls = {
      healthy: false,
      checkedAt: "2026-12-08T10:00:00Z",
      trialBalance: [
        { currency: "KES", debitSide: "100.00", creditSide: "99.99", difference: "0.01" },
        { currency: "USD", debitSide: "10.00", creditSide: "10.00", difference: "0.00" },
      ],
      unbalancedEntries: Array.from({ length: 11 }, (_, index) => ({
        journalEntryId: index + 1,
        entryType: "PAYOUT_RESERVE",
        currency: "KES",
        totalDebit: "50.00",
        totalCredit: "49.99",
        createdAt: null,
      })),
      balanceMismatches: [
        {
          accountId: 7,
          accountName: "Float account",
          accountType: "PAYOUT_FLOAT",
          currency: "KES",
          storedBalance: "50.00",
          newestLineBalance: "49.99",
          difference: "0.01",
        },
      ],
      reservedMismatches: [
        {
          accountId: 9,
          accountName: "Reserved account",
          accountType: "MERCHANT_RESERVED",
          currency: "KES",
          storedBalance: "75.00",
          activeHolds: "50.00",
          difference: "25.00",
        },
      ],
    };

    render(<ControlsView data={data} />);
    const reserved = within(
      screen.getByRole("region", { name: "Reserved money that doesn't match its holds" })
    );
    expect(reserved.getByText("Reserved account")).toBeTruthy();
    const entries = within(screen.getByRole("region", { name: "Entries that don't balance" }));
    expect(entries.getByText("1–10 of 11")).toBeTruthy();
    expect(entries.queryByRole("link", { name: "JE-11" })).toBeNull();
    fireEvent.click(entries.getByRole("button", { name: "Next page" }));
    expect(entries.getByRole("link", { name: "JE-11" })).toBeTruthy();
    fireEvent.change(entries.getByRole("searchbox"), { target: { value: "JE-1" } });
    expect(entries.getByText("1–3 of 3")).toBeTruthy();

    const trial = within(screen.getByRole("region", { name: "Trial balance" }));
    expect(trial.queryByRole("searchbox")).toBeNull();
    expect(trial.getByText("USD")).toBeTruthy();
    expect(trial.getByText("KES")).toBeTruthy();
    const accounts = within(
      screen.getByRole("region", { name: "Accounts that don't match their lines" })
    );
    fireEvent.change(accounts.getByRole("searchbox"), { target: { value: "missing" } });
    expect(accounts.getByText("No matching records")).toBeTruthy();
    expect(screen.getByText("Action required: 14 breaks")).toBeTruthy();
  });
});

describe("journal entry figures", () => {
  it("distinguishes all matching entries from counts on the displayed page", () => {
    const entry: EntryRow = {
      journalEntryId: 4,
      postingKey: null,
      entryType: "PAYOUT_RESERVE",
      sourceSystem: "PAYOUT",
      sourceReference: null,
      currency: "KES",
      totalAmount: "50.00",
      createdAt: null,
      createdBy: null,
      reversesEntryId: null,
      description: null,
    };

    render(
      <EntriesRegister
        initial={{
          records: [entry, { ...entry, journalEntryId: 5, sourceSystem: null, reversesEntryId: 3 }],
          pageNumber: 0,
          pageSize: 10,
          totalRecords: 31,
          totalPages: 4,
        }}
        initialError={null}
        initialQuery={defaultEntriesQuery()}
        canExport={false}
        initialTotals={{
          collections: [{ currency: "KES", amount: "120.00" }],
          payouts: [{ currency: "KES", amount: "230.00" }],
        }}
        initialTotalsError={null}
      />
    );

    const figures = within(screen.getByRole("region", { name: "Journal entries figures" }));
    expect(
      figures.getByText("Journal entries").parentElement?.nextElementSibling?.textContent
    ).toContain("31");
    expect(
      figures.getByText("On this page").parentElement?.nextElementSibling?.textContent
    ).toContain("2");
    // Sums come from every matching entry (31, across 4 pages), not from the 2 rows on this page.
    expect(
      figures.getByText("Collection journal total").parentElement?.nextElementSibling?.textContent
    ).toContain("KES 120");
    expect(
      figures.getByText("Payout journal total").parentElement?.nextElementSibling?.textContent
    ).toContain("KES 230");
  });

  it("shows which entry a reversal reverses, right in the row", () => {
    const entry: EntryRow = {
      journalEntryId: 4,
      postingKey: null,
      entryType: "PAYOUT_RESERVE",
      sourceSystem: "PAYOUT",
      sourceReference: null,
      currency: "KES",
      totalAmount: "50.00",
      createdAt: null,
      createdBy: null,
      reversesEntryId: null,
      description: null,
    };
    render(
      <EntriesRegister
        initial={{
          records: [
            entry,
            { ...entry, journalEntryId: 9, entryType: "REVERSAL", reversesEntryId: 4 },
          ],
          pageNumber: 0,
          pageSize: 10,
          totalRecords: 2,
          totalPages: 1,
        }}
        initialError={null}
        initialQuery={defaultEntriesQuery()}
        canExport={false}
        initialTotals={null}
        initialTotalsError={null}
      />
    );

    expect(screen.getByText("Reversal")).toBeTruthy();
    // Once as the row's own entry link (journalEntryId 4), once as "Reverses JE-4" on the reversal row.
    expect(screen.getAllByRole("link", { name: "JE-4" })).toHaveLength(2);
    expect(screen.getByText(/Reverses/)).toBeTruthy();
  });
});
