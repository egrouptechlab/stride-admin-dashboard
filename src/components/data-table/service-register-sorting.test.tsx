import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PaymentRegister } from "@/features/collections/components/registers";
import { SuspenseQueue } from "@/features/collections/components/suspense-queue";
import type { PaymentPage, SuspensePage } from "@/features/collections/model";
import { AccountsRegister } from "@/features/finance/service/components/accounts-register";
import { BalancesRegister } from "@/features/finance/service/components/balances-register";
import {
  defaultAccountsQuery,
  defaultBalancesQuery,
  type AccountRow,
  type MerchantBalancesReport,
  type ReportPage,
} from "@/features/finance/service/model";

// No list sends a sort to its service: these tables sort the rows they already hold.
const load = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/collections/actions", () => ({
  loadPaymentsPageAction: load,
  loadPushesPageAction: load,
  loadRequestsPageAction: load,
}));
vi.mock("@/features/collections/suspense-actions", () => ({ loadSuspensePageAction: load }));
vi.mock("@/features/finance/service/actions", () => ({
  loadAccountsAction: load,
  loadMerchantBalancesAction: load,
}));
vi.mock("@/features/finance/service/export-actions", () => ({
  exportAccountsAction: vi.fn(),
  exportBalancesAction: vi.fn(),
}));
afterEach(() => {
  cleanup();
  load.mockReset();
});

const paging = { page: 1, pageSize: 10, totalItems: 3, totalPages: 1 };
const reportPaging = { pageNumber: 0, pageSize: 10, totalRecords: 3, totalPages: 1 };

/** Clicks a column header, then returns which of `texts` each body row holds, top to bottom. */
function orderAfterClicking(table: string, header: string, texts: string[]) {
  const view = within(screen.getByRole("table", { name: table }));
  const [headers] = view.getAllByRole("row");
  fireEvent.click(within(headers).getByRole("button", { name: new RegExp(header) }));
  return view
    .getAllByRole("row")
    .map((row) => texts.find((text) => row.textContent?.includes(text)))
    .filter(Boolean);
}

/** A list reload is started by a timer, so give one the chance to run before checking. */
async function expectNoReload() {
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(load).not.toHaveBeenCalled();
}

it("sorts the payments on screen, amounts by value", async () => {
  const payment = (id: number, receipt: string, amount: string) => ({
    publicId: `p${id}`,
    receipt,
    paybill: { id: 1, shortcode: "123456" },
    request: null,
    referenceCode: null,
    source: "C2B",
    amount,
    netAmount: amount,
    feeAmount: "0",
    currency: "KES",
    status: "ALLOCATED",
    merchantName: "Acme",
    serviceCode: null,
    receivedAt: `2026-12-0${id}T08:00:00Z`,
    ledgerEntryId: 1,
  });
  const receipts = ["RCPTB", "RCPTA", "RCPTC"];
  const initial = {
    ...paging,
    items: [payment(3, "RCPTB", "900"), payment(2, "RCPTA", "10000"), payment(1, "RCPTC", "50")],
    totals: {},
    unposted: 0,
    money: { received: [], unposted: [] },
  } as unknown as PaymentPage;
  render(
    <PaymentRegister initial={initial} initialQuery={{ page: 1, pageSize: 10 }} paybills={[]} />
  );
  expect(orderAfterClicking("Received payments", "^Amount", receipts)).toEqual([
    "RCPTC",
    "RCPTB",
    "RCPTA",
  ]);
  expect(orderAfterClicking("Received payments", "^Received", receipts)).toEqual([
    "RCPTC",
    "RCPTA",
    "RCPTB",
  ]);
  await expectNoReload();
});

it("sorts the suspense cases on screen, closed ones last by SLA", async () => {
  const suspenseCase = (id: number, receipt: string, status: string) => ({
    id,
    receipt,
    status,
    reasonCode: "UNKNOWN",
    amount: "100",
    currency: "KES",
    paybill: { id: 1, shortcode: "123456" },
    billRefRaw: null,
    takenBy: null,
    createdAt: `2026-12-0${id}T08:00:00Z`,
    slaDeadlineAt: `2026-12-0${id}T12:00:00Z`,
  });
  const receipts = ["RCPTB", "RCPTA", "RCPTC"];
  const initial = {
    ...paging,
    items: [
      suspenseCase(3, "RCPTB", "OPEN"),
      suspenseCase(1, "RCPTA", "CLOSED"),
      suspenseCase(2, "RCPTC", "OPEN"),
    ],
    totals: {},
    overdueOpen: 0,
    money: { held: [] },
    rawCases: 0,
  } as unknown as SuspensePage;
  render(
    <SuspenseQueue initial={initial} initialQuery={{ page: 1, pageSize: 10 }} paybills={[]} />
  );
  expect(orderAfterClicking("Suspense cases", "^SLA", receipts)).toEqual([
    "RCPTC",
    "RCPTB",
    "RCPTA",
  ]);
  expect(orderAfterClicking("Suspense cases", "^Opened", receipts)).toEqual([
    "RCPTA",
    "RCPTC",
    "RCPTB",
  ]);
  await expectNoReload();
});

it("sorts the ledger accounts on screen", async () => {
  const account = (accountId: number, accountName: string, balance: string) => ({
    accountId,
    accountName,
    balance,
    accountType: "PAYOUT_FLOAT",
    ownerType: "ORGANISATION",
    ownerRef: null,
    currency: "KES",
    balanceIncreasesOn: "DEBIT",
    allowNegative: true,
    status: "ACTIVE",
    version: 1,
    updatedAt: null,
  });
  const names = ["Float A", "Float B", "Float C"];
  const initial: ReportPage<AccountRow> = {
    ...reportPaging,
    records: [
      account(1, "Float A", "900.00"),
      account(2, "Float B", "-5.00"),
      account(3, "Float C", "10000.00"),
    ],
  };
  render(
    <AccountsRegister
      initial={initial}
      initialError={null}
      initialQuery={defaultAccountsQuery()}
      canExport={false}
    />
  );
  expect(orderAfterClicking("Ledger accounts", "^Balance", names)).toEqual([
    "Float B",
    "Float A",
    "Float C",
  ]);
  expect(orderAfterClicking("Ledger accounts", "^Balance", names)).toEqual([
    "Float C",
    "Float A",
    "Float B",
  ]);
  await expectNoReload();
});

it("sorts the merchant balances on screen", async () => {
  const balance = (organisationId: number, merchantName: string, available: string) => ({
    organisationId,
    merchantName,
    available,
    reserved: "0.00",
    total: available,
    currency: "KES",
    availableAccountId: null,
    availableVersion: null,
    reservedAccountId: null,
    reservedVersion: null,
    status: "ACTIVE",
    activeHoldCount: 0,
    activeHoldAmount: "0.00",
    updatedAt: null,
  });
  const names = ["Baraka", "Acme", "Chui"];
  const initial: MerchantBalancesReport = {
    page: {
      ...reportPaging,
      records: [
        balance(1, "Baraka", "10000.00"),
        balance(2, "Acme", "900.00"),
        balance(3, "Chui", "50.00"),
      ],
    },
    totalsByStatus: { ACTIVE: 3 },
    availableByCurrency: [],
    reservedByCurrency: [],
  };
  render(
    <BalancesRegister
      initial={initial}
      initialError={null}
      initialQuery={defaultBalancesQuery()}
      canExport={false}
    />
  );
  expect(orderAfterClicking("Merchant balances", "^Merchant", names)).toEqual([
    "Acme",
    "Baraka",
    "Chui",
  ]);
  expect(orderAfterClicking("Merchant balances", "^Available", names)).toEqual([
    "Chui",
    "Acme",
    "Baraka",
  ]);
  await expectNoReload();
});
