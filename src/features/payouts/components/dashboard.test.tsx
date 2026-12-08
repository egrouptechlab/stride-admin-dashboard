import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { PayoutsDashboard } from "../model";
import type { LivePayouts } from "../service/live";

vi.mock("../dashboard-actions", () => ({ loadPayoutDashboardAction: vi.fn() }));
vi.mock("../service/live-actions", () => ({ loadLivePayoutsAction: vi.fn() }));

const { PayoutsDashboardView } = await import("./dashboard");

afterEach(cleanup);

const DAY = "2026-12-01";
const money = (amount: string) => ({ currency: "KES", count: 3, amount });

const data: PayoutsDashboard = {
  paidOut: [{ ...money("12500"), feeAmount: "150" }],
  successRate: { success: 3, ended: 4, rateBps: 7500 },
  completionSeconds: { count: 3, p50: 40, p95: 90 },
  payouts: { total: 5, byStatus: { SUCCESS: 3, FAILED: 1, PENDING: 1 }, byRail: [] },
  providerSuccess: [
    {
      provider: { id: 1, code: "MPESA", name: "M-Pesa" },
      success: 3,
      failed: 1,
      returned: 0,
      unknown: 0,
      successRateBps: 7500,
    },
  ],
  failureCodes: [{ failureCode: "INSUFFICIENT_FUNDS", count: 1 }],
  topMerchants: [{ ...money("12500"), merchantId: 7, merchantName: "Acme" }],
  series: {
    unit: "hour",
    buckets: [
      { start: "2026-11-30T21:00:00Z", paid: [money("5000")], successRateBps: 10000 },
      { start: "2026-11-30T22:00:00Z", paid: [money("7500")], successRateBps: 5000 },
    ],
  },
  previous: {
    from: "2026-11-29T21:00:00Z",
    to: "2026-11-30T21:00:00Z",
    paidOut: [{ ...money("10000"), feeAmount: "120" }],
    successRate: { success: 2, ended: 2, rateBps: 10000 },
    completionSeconds: { count: 2, p50: 50, p95: 80 },
    series: {
      buckets: [
        { start: "2026-11-29T21:00:00Z", paid: [money("4000")] },
        { start: "2026-11-29T22:00:00Z", paid: [money("6000")] },
      ],
    },
  },
};

const live: LivePayouts = {
  byStatus: [
    { status: "SUCCESS", count: 4 },
    { status: "FAILED", count: 1 },
    { status: "UNKNOWN", count: 2 },
  ],
  total: 6,
  unknown: 2,
  byDestination: [
    { destinationType: "MOBILE_MONEY", count: 5 },
    { destinationType: "PESALINK_PHONE", count: 0 },
    { destinationType: "BANK_ACCOUNT", count: 1 },
  ],
  paid: {
    count: 5,
    totals: [
      { currency: "KES", amount: "6400.00", customerCharges: "0.00", merchantCharges: "25.00" },
    ],
  },
  recent: [
    {
      payoutId: "p-1",
      status: "SUCCESS",
      merchantTransactionId: "TXN-001",
      reference: null,
      merchantId: 7,
      merchantTradingName: "Acme",
      merchantCode: null,
      serviceCode: null,
      payoutAccountIdentifier: null,
      payoutAccountName: null,
      providerCode: null,
      providerName: null,
      providerRequestId: null,
      providerTransactionId: null,
      destinationType: "MOBILE_MONEY",
      payoutType: "PAYOUT",
      recipient: "2547****678",
      recipientName: null,
      merchantBillRef: null,
      amount: "2500",
      currency: "KES",
      customerCharges: null,
      merchantCharges: null,
      createdAt: null,
      submittedAt: "2026-12-01T06:00:00Z",
      completedAt: null,
      updatedAt: null,
      resultDescription: null,
    },
  ],
  error: null,
};

const view = (liveData: LivePayouts | null = live, sample = false) =>
  render(
    <PayoutsDashboardView
      initial={data}
      initialLive={liveData}
      sample={sample}
      initialPeriod={{ fromDay: DAY, toDay: DAY }}
      today={DAY}
    />
  );

/** The figure card a label heads: its term and value in the period's figures. */
function figureCard(label: string) {
  const term = screen.getAllByRole("term").find((node) => node.textContent?.trim() === label);
  if (!term?.parentElement) throw new Error(`No figure card "${label}"`);
  return term.parentElement;
}

describe("payouts overview", () => {
  it("lays out cards like the Collections overview, with no band headings", () => {
    view();
    for (const name of ["Where the money went", "What went wrong", "This period"])
      expect(screen.queryByRole("heading", { name })).not.toBeInTheDocument();
    for (const name of ["Money paid out", "Payouts by status", "Providers", "Latest payouts"])
      expect(screen.getByRole("heading", { level: 3, name })).toBeInTheDocument();
  });

  it("keeps to figure cards, as Collections does: no Needs attention list", () => {
    view();
    expect(screen.queryByRole("region", { name: /Needs attention/ })).not.toBeInTheDocument();
  });

  it("shows providers once, with the success rate beside each", () => {
    view();
    expect(screen.getByRole("heading", { name: "Providers" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Success by provider" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Table view of Providers/ }));
    const card = screen.getByRole("region", { name: "Providers" });
    expect(within(card).getByRole("table")).toBeInTheDocument();
    expect(within(card).getByText("75.00%")).toBeInTheDocument();
  });

  it("counts unknown outcomes from payout-service in a figure card opening the list of them", () => {
    view();
    const card = figureCard("Outcome unknown");
    expect(within(card).getByRole("link", { name: "Outcome unknown" })).toHaveAttribute(
      "href",
      "/payouts/list?status=UNKNOWN"
    );
    expect(within(card).getByText("2")).toBeInTheDocument();
  });

  it("lists the latest payouts, each opening its record", () => {
    view();
    const link = screen.getByRole("link", { name: /TXN-001/ });
    expect(link.getAttribute("href")).toContain("p-1");
    expect(within(link).getByText(/2,500/)).toBeInTheDocument();
    expect(within(link).queryByText("2547****678")).not.toBeInTheDocument();
  });

  it("says so when payout-service can't be read, keeping the portal figures", () => {
    view(null);
    expect(screen.getAllByText(/payout-service could not be reached/).length).toBeGreaterThan(0);
    // The count is payout-service's alone: a dash when it can't be read, never the portal's guess.
    expect(within(figureCard("Outcome unknown")).getByText("—")).toBeInTheDocument();
  });

  it("takes the cards from payout-service while the portal's figures are only a sample", () => {
    view(live, true);
    expect(within(figureCard("Paid out")).getByText("KES 6,400")).toBeInTheDocument();
    expect(within(figureCard("Paid out")).getByText("5 payouts")).toBeInTheDocument();
    expect(within(figureCard("Fees charged")).getByText("KES 25")).toBeInTheDocument();
    expect(within(figureCard("Payouts made")).getByText("5")).toBeInTheDocument();
    // 4 paid of the 5 that ended (paid or failed), as payout-service counts them.
    expect(within(figureCard("Success rate")).getByText("80.00%")).toBeInTheDocument();
    expect(screen.queryByText("Time to pay")).not.toBeInTheDocument();
  });

  it("counts where payouts were paid from payout-service while the rails are only a sample", () => {
    view(live, true);
    expect(screen.queryByRole("heading", { name: "By rail" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Table view of Paid to/ }));
    const card = screen.getByRole("region", { name: "Paid to" });
    const table = within(card).getByRole("table");
    expect(within(table).getByText("Mobile money")).toBeInTheDocument();
    expect(within(table).getByText("Bank account")).toBeInTheDocument();
    // A type with no payouts in the period is left out, never shown as a sample's guess.
    expect(within(table).queryByText("PesaLink (phone)")).not.toBeInTheDocument();
  });

  it("shows a dash, never zero, while payout-service sends no totals", () => {
    view({ ...live, paid: { count: 5, totals: null } }, true);
    expect(within(figureCard("Paid out")).getByText("—")).toBeInTheDocument();
    expect(within(figureCard("Paid out")).getByText("5 payouts")).toBeInTheDocument();
  });

  it("shows payout-service's own figures as real, opening its lists", () => {
    const { byRail, ...payouts } = data.payouts;
    void byRail;
    render(
      <PayoutsDashboardView
        initial={{ ...data, source: "payout-service", payouts }}
        initialLive={live}
        sample
        initialPeriod={{ fromDay: DAY, toDay: DAY }}
        today={DAY}
      />
    );
    expect(screen.queryByText(/Sample figures/)).not.toBeInTheDocument();
    expect(within(figureCard("Paid out")).getByText("KES 12,500")).toBeInTheDocument();
    expect(within(figureCard("Paid out")).getByRole("link")).toHaveAttribute(
      "href",
      `/payouts/made?fromDay=${DAY}&toDay=${DAY}`
    );
    expect(screen.getByRole("heading", { name: "Paid to" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "By rail" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acme" })).toHaveAttribute(
      "href",
      `/payouts/made?merchantId=7&fromDay=${DAY}&toDay=${DAY}`
    );
  });

  it("never counts a negative number of other currencies", () => {
    render(
      <PayoutsDashboardView
        initial={{ ...data, paidOut: [] }}
        initialLive={live}
        initialPeriod={{ fromDay: DAY, toDay: DAY }}
        today={DAY}
      />
    );
    expect(screen.queryByText(/\+-\d/)).not.toBeInTheDocument();
  });
});
