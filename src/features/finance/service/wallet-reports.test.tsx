import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { chooseOption } from "@/test/searchable-select";
vi.mock("server-only", () => ({}));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "session-token" }) }),
}));
const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  requireSession: vi.fn(async () => ({ user: { id: 7 }, grants: [] })),
}));
vi.mock("@/lib/auth/permissions", () => ({
  hasPermission: (_grants: unknown, code: string) => can.codes.has(code),
  hasAnyPermission: (_grants: unknown, codes: readonly string[]) =>
    codes.some((code) => can.codes.has(code)),
}));

import { loadWalletPaymentsAction, loadWalletSummaryAction } from "./actions";
import { WalletPaymentsRegister } from "./components/wallet-payments-register";
import { WalletSummaryRegister } from "./components/wallet-summary-register";
import { exportWalletPaymentsAction, exportWalletSummaryAction } from "./export-actions";
import {
  defaultWalletPaymentsQuery,
  defaultWalletSummaryQuery,
  type WalletPaymentsReport,
  type WalletSummaryReport,
} from "./model";

/*
 * The wallet reports through the real finance-service client and transport against a fake fetch:
 * what is sent, what the screens show and what the exports hold.
 */

const walletId = "11111111-1111-4111-8111-111111111111";
const figures = {
  currency: "KES",
  available: "79980.00",
  reserved: "0.00",
  allocated: "100000.00",
  returned: "0.00",
  captured: "20020.00",
  released: "0.00",
  fees: "20.00",
};
const summary: WalletSummaryReport = {
  from: "2026-11-30T21:00:00Z",
  to: "2026-12-07T21:00:00Z",
  wallets: {
    records: [
      {
        walletId,
        displayName: "Events",
        purposeCode: "EVENTS",
        ownerId: "ops",
        status: "ACTIVE",
        ...figures,
        balanceMatchesMovements: true,
      },
    ],
    pageNumber: 0,
    pageSize: 10,
    totalRecords: 30,
    totalPages: 3,
  },
  totals: [figures],
};
const payments: WalletPaymentsReport = {
  from: summary.from,
  to: summary.to,
  payments: {
    records: [
      {
        paymentId: "p-1",
        walletId,
        displayName: "Events",
        ownerId: "ops",
        reference: "ref-1",
        payeeName: "Acme Ltd",
        destinationType: "MPESA",
        amount: "20000.00",
        totalDebit: "20020.00",
        fee: "20.00",
        currency: "KES",
        status: "SUCCEEDED",
        proposedBy: 7,
        approvedBy: 8,
        payoutId: "po-1",
        failureCode: null,
        proposedAt: "2026-12-02T08:00:00Z",
      },
    ],
    pageNumber: 0,
    pageSize: 10,
    totalRecords: 3,
    totalPages: 1,
  },
  totals: [
    { currency: "KES", status: "FAILED", count: 2, amount: "500.00", fees: "0.00" },
    { currency: "KES", status: "SUCCEEDED", count: 1, amount: "20000.00", fees: "20.00" },
  ],
};
const today = "2026-12-07";
const summaryQuery = { ...defaultWalletSummaryQuery(today), fromDay: "2026-12-01" };
const paymentsQuery = { ...defaultWalletPaymentsQuery(today), fromDay: "2026-12-01" };

let payload: unknown;
let fetchMock: ReturnType<typeof vi.fn>;
const lastCall = () => {
  const [url, init] = fetchMock.mock.calls.at(-1) as unknown as [URL, RequestInit];
  return { url: new URL(String(url)), headers: init.headers as Record<string, string> };
};

beforeEach(() => {
  can.codes = new Set(["psp.ledger.view", "psp.report.view"]);
  vi.stubEnv("FINANCE_SERVICE_BASE_URL", "https://finance.test");
  vi.stubEnv("FINANCE_SERVICE_DASHBOARD_API_KEY", "dash-key");
  payload = summary;
  fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify({ success: true, payload }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  push.mockClear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("loading the wallet reports", () => {
  it("asks for the summary with the dashboard key, EAT days as UTC and only the set filters", async () => {
    const result = await loadWalletSummaryAction({
      ...summaryQuery,
      purposeCode: "EVENTS",
      status: "ACTIVE",
      page: 2,
    });
    expect(result).toMatchObject({ success: true, data: { totals: [{ captured: "20020.00" }] } });
    const { url, headers } = lastCall();
    expect(url.pathname).toBe("/reports/wallets/summary");
    expect(headers["X-Dashboard-Api-Key"]).toBe("dash-key");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: "2026-11-30T21:00:00.000Z",
      to: "2026-12-07T21:00:00.000Z",
      page: "1",
      size: "10",
      purposeCode: "EVENTS",
      status: "ACTIVE",
    });
  });

  it("asks for one wallet's payments, keeping a payment never held without a fee", async () => {
    const [row] = payments.payments.records;
    payload = {
      ...payments,
      payments: { ...payments.payments, records: [{ ...row, totalDebit: null, fee: null }] },
    };
    const result = await loadWalletPaymentsAction({ ...paymentsQuery, walletId });
    expect(result.success && result.data.payments.records[0]).toMatchObject({
      totalDebit: null,
      fee: null,
    });
    expect(lastCall().url.pathname).toBe("/reports/wallets/payments");
    expect(lastCall().url.searchParams.get("walletId")).toBe(walletId);
  });

  it("refuses without ledger view, an unknown status or a missing period, before any call", async () => {
    expect((await loadWalletPaymentsAction({ ...paymentsQuery, status: "ODD" })).success).toBe(
      false
    );
    expect(
      (await loadWalletSummaryAction({ ...summaryQuery, fromDay: "", toDay: "" })).success
    ).toBe(false);
    can.codes = new Set(["psp.payout.view"]);
    expect(await loadWalletSummaryAction(summaryQuery)).toEqual({
      success: false,
      message: "You can't view wallet reports",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("exporting the wallet reports", () => {
  it("writes readable rows, and needs report view", async () => {
    payload = { ...summary, wallets: { ...summary.wallets, totalRecords: 1 } };
    const wallets = await exportWalletSummaryAction(summaryQuery);
    expect(wallets.success && wallets.content).toContain('"KES 79,980"');
    expect(wallets.success && wallets.content).toContain('"Agrees"');
    payload = { ...payments, payments: { ...payments.payments, totalRecords: 1 } };
    const paid = await exportWalletPaymentsAction(paymentsQuery);
    expect(paid.success && paid.content).toContain('"M-Pesa number"');
    expect(paid.success && paid.content).toContain('"KES 20,020"');
    can.codes = new Set(["psp.ledger.view"]);
    expect((await exportWalletSummaryAction(summaryQuery)).success).toBe(false);
  });
});

const tile = (region: string, name: string) =>
  within(screen.getByRole("region", { name: region }))
    .getByText(name)
    .closest("dt")?.nextElementSibling?.textContent;

describe("wallet summary screen", () => {
  const show = (data: WalletSummaryReport | null, error = null as never) =>
    render(
      <WalletSummaryRegister
        initial={data}
        initialError={error}
        initialQuery={summaryQuery}
        canExport
      />
    );

  it("shows the service's totals and opens a wallet from its row", () => {
    show(summary);
    expect(tile("Wallet summary figures", "Available now")).toContain("KES 79,980");
    expect(tile("Wallet summary figures", "Spent in the period")).toContain(
      "KES 20 of it provider fees"
    );
    fireEvent.click(screen.getByRole("row", { name: /Events/ }));
    expect(push).toHaveBeenCalledWith(`/finance/wallets/${walletId}`);
  });

  it("calls out a wallet whose budget doesn't agree with its movements", () => {
    const [row] = summary.wallets.records;
    show({
      ...summary,
      wallets: { ...summary.wallets, records: [{ ...row, balanceMatchesMovements: false }] },
    });
    expect(screen.getByText(/Events's budget doesn't agree with its movements/)).toBeTruthy();
    expect(screen.getByText("Doesn't agree")).toBeTruthy();
  });

  it("says wallets are off when Finance answers 404, and claims no figures", () => {
    show(null, {
      endpoint: "GET /reports/wallets/summary",
      status: 404,
      message: "x",
      body: null,
    } as never);
    expect(screen.getByText(/wallets aren't switched on there yet/)).toBeTruthy();
    expect(tile("Wallet summary figures", "Available now")).toBe("—");
  });

  it("keeps a new page size, though the pager also asks for page 1", async () => {
    show(summary);
    await chooseOption("Rows per page", "50", "50");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(lastCall().url.searchParams.get("size")).toBe("50"));
  });
});

describe("wallet payments screen", () => {
  it("shows what was paid, its fees and what failed, and opens the wallet's payments", () => {
    render(
      <WalletPaymentsRegister
        initial={payments}
        initialError={null}
        initialQuery={paymentsQuery}
        canExport
      />
    );
    expect(tile("Wallet payments figures", "Payments")).toContain("2 failed or refused");
    expect(tile("Wallet payments figures", "Paid")).toContain("KES 20,000");
    expect(tile("Wallet payments figures", "Provider fees paid")).toContain("KES 20");
    fireEvent.click(screen.getByRole("row", { name: /Acme Ltd/ }));
    expect(push).toHaveBeenCalledWith(`/finance/wallets/${walletId}?tab=payments&status=SUCCEEDED`);
  });
});
