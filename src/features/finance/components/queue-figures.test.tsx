import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { PlatformPaymentQueue } from "./platform-payment-queue";
import { RefundQueue } from "./refund-queue";
import type { PlatformPayment } from "../platform-payments";
import type { OpsRefund } from "../refunds";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("../platform-payment-actions", () => ({
  approvePlatformPaymentAction: vi.fn(),
  rejectPlatformPaymentAction: vi.fn(),
}));
vi.mock("../wallets/actions", () => ({
  approveWalletPaymentAction: vi.fn(),
  rejectWalletPaymentAction: vi.fn(),
}));
vi.mock("../refund-actions", () => ({ approveRefundAction: vi.fn(), rejectRefundAction: vi.fn() }));
vi.mock("./propose-platform-payment-dialog", () => ({ ProposePlatformPaymentButton: () => null }));
afterEach(cleanup);

it("labels platform payment figures as limited to loaded results", () => {
  const payment: PlatformPayment = {
    paymentId: "1",
    reference: "ref",
    payeeName: "Example",
    destinationType: "MPESA",
    phoneNumber: "254712345678",
    bankCode: null,
    bankAccountNumber: null,
    bankAccountName: null,
    shortCode: null,
    accountReference: null,
    payoutAccountId: 3,
    payoutAccountIdentifier: "123",
    amount: "50",
    currency: "KES",
    narration: "Test",
    invoiceReference: null,
    status: "PENDING_APPROVAL",
    proposedBy: 7,
    approvedBy: null,
    rejectedBy: null,
    rejectionReason: null,
    failureCode: null,
    createdAt: "2026-12-08T08:00:00",
  };
  render(
    <PlatformPaymentQueue
      initial={[payment, { ...payment, paymentId: "2", proposedBy: 8 }]}
      status="PENDING_APPROVAL"
      floats={[]}
      selfId={7}
      can={{ approve: false, reject: false, propose: false }}
    />
  );
  const figures = within(screen.getByRole("region", { name: "Platform payment figures" }));
  expect(
    figures.getByText("Payments loaded").parentElement?.nextElementSibling?.textContent
  ).toContain("2");
  expect(
    figures.getByText("Proposed by you").parentElement?.nextElementSibling?.textContent
  ).toContain("1");
  expect(
    figures.getByText("Source accounts").parentElement?.nextElementSibling?.textContent
  ).toContain("1");
  expect(figures.getByText("Selected status · up to 200")).toBeTruthy();
});

it("counts and pages a wallet's payments over the whole status, not the page shown", () => {
  render(
    <PlatformPaymentQueue
      initial={[]}
      status="PENDING_APPROVAL"
      floats={[]}
      selfId={7}
      can={{ approve: false, reject: false, propose: false }}
      wallet={{ walletId: "w-1", currency: "KES", name: "Events" }}
      paging={{ page: 3, pageSize: 25, totalItems: 50 }}
    />
  );
  const figures = within(screen.getByRole("region", { name: "Wallet payment figures" }));
  expect(figures.getByText("Payments").parentElement?.nextElementSibling?.textContent).toContain(
    "50"
  );
  // Past the last page (its payments were just decided): the pages are still there to go back to.
  screen.getByRole("button", { name: "Previous page" }).click();
  expect(push).toHaveBeenCalledWith("/finance/wallets/w-1?tab=payments&page=2");
});

it("labels refund figures as limited to loaded results", () => {
  const refund: OpsRefund = {
    refundId: "1",
    receiptId: "receipt",
    organisationId: 12,
    amount: "50",
    reason: "Test",
    status: "PENDING_APPROVAL",
    proposedBy: 7,
    approvedBy: null,
    rejectedBy: null,
    rejectionReason: null,
    failureCode: null,
    createdAt: "2026-12-08T08:00:00",
  };
  render(
    <RefundQueue
      initial={[refund, { ...refund, refundId: "2", proposedBy: 8 }]}
      status="PENDING_APPROVAL"
      selfId={7}
      can={{ approve: false, reject: false }}
    />
  );
  const figures = within(screen.getByRole("region", { name: "Refund figures" }));
  expect(
    figures.getByText("Refunds loaded").parentElement?.nextElementSibling?.textContent
  ).toContain("2");
  expect(
    figures.getByText("Proposed by you").parentElement?.nextElementSibling?.textContent
  ).toContain("1");
  expect(
    figures.getByText("Organisations").parentElement?.nextElementSibling?.textContent
  ).toContain("1");
  expect(figures.getByText("Selected status · up to 200")).toBeTruthy();
});
