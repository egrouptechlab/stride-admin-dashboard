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
  approvals: {
    STAFF: { count: 0, oldestWaitingSince: null },
    MERCHANT: { count: 0, oldestWaitingSince: null },
  },
  attention: { UNKNOWN: 9, STUCK: 0, RETRYABLE: 0 },
  screening: { open: 0, hit: 0, review: 0, oldestCheckedAt: null },
  float: { accounts: 2, belowThreshold: 0, stale: 0 },
  webhooks: { failed: 0, dead: 0, byMerchant: [] },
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
    { status: "UNKNOWN", count: 2 },
  ],
  total: 6,
  unknown: 2,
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
      destinationType: "MOBILE",
      payoutType: "PAYOUT",
      recipient: "2547****678",
      recipientName: null,
      merchantBillRef: null,
      amount: "2500",
      currency: "KES",
      customerCharges: null,
      merchantCharges: null,
      submittedAt: "2026-12-01T06:00:00Z",
      completedAt: null,
      resultDescription: null,
    },
  ],
  error: null,
};

const view = (liveData: LivePayouts | null = live) =>
  render(
    <PayoutsDashboardView
      initial={data}
      initialLive={liveData}
      initialPeriod={{ fromDay: DAY, toDay: DAY }}
      today={DAY}
    />
  );

describe("payouts overview", () => {
  it("lays out cards like the Collections overview, with no band headings", () => {
    view();
    for (const name of ["Where the money went", "What went wrong", "This period"])
      expect(screen.queryByRole("heading", { name })).not.toBeInTheDocument();
    for (const name of ["Money paid out", "Payouts by status", "Providers", "Latest payouts"])
      expect(screen.getByRole("heading", { level: 3, name })).toBeInTheDocument();
  });

  it("shows Needs attention only for what is waiting", () => {
    view();
    const attention = screen.getByRole("region", { name: /Needs attention/ });
    expect(within(attention).getAllByRole("link")).toHaveLength(1);
    view({ ...live, unknown: 0 });
    expect(screen.getAllByRole("region", { name: /Needs attention/ })).toHaveLength(1);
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

  it("counts unknown outcomes from payout-service and opens its worklist", () => {
    view();
    const attention = screen.getByRole("region", { name: /Needs attention/ });
    const link = within(attention).getByRole("link", { name: /Outcome unknown/ });
    expect(link).toHaveAttribute("href", "/payouts/unknown");
    expect(within(link).getByText("2")).toBeInTheDocument();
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
    const attention = screen.getByRole("region", { name: /Needs attention/ });
    const link = within(attention).getByRole("link", { name: /Outcome unknown/ });
    expect(link).toHaveAttribute("href", "/payouts/attention?reason=UNKNOWN");
  });
});
