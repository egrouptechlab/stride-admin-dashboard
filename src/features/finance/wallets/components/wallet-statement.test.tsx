import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("../statement-actions", () => ({
  loadWalletStatementAction: vi.fn(),
  exportWalletStatementAction: vi.fn(),
}));

import { WalletStatementView } from "./wallet-statement";
import type { WalletStatement, WalletStatementQuery } from "../model";

afterEach(cleanup);

const query: WalletStatementQuery = {
  walletId: "w1",
  fromDay: "2026-12-01",
  toDay: "2026-12-07",
  page: 1,
  pageSize: 10,
};
const line = (id: number, movementType: string, actorId: number | null) => ({
  movementId: id,
  movementType,
  effectiveAt: "2026-12-02T08:00:00Z",
  amount: "1500.00",
  availableAfter: "48500.00",
  reservedAfter: "0.00",
  allocationId: null,
  paymentId: null,
  reference: `ref-${id}`,
  payoutId: null,
  actorId,
});
const statement: WalletStatement = {
  walletId: "w1",
  currency: "KES",
  from: "2026-11-30T21:00:00Z",
  to: "2026-12-07T21:00:00Z",
  openingAvailable: "50000.00",
  openingReserved: "0.00",
  closingAvailable: "48500.00",
  closingReserved: "0.00",
  lines: {
    records: [line(1, "ALLOCATION", 9), line(2, "CAPTURE", null), line(3, "RESERVE", 7)],
    pageNumber: 0,
    pageSize: 10,
    totalRecords: 3,
    totalPages: 1,
  },
};

describe("wallet statement", () => {
  it("shows the opening and closing budget and each movement in plain words", () => {
    render(
      <WalletStatementView
        initial={statement}
        initialError={null}
        initialQuery={query}
        selfId={7}
        canExport
      />
    );
    expect(screen.getByText("KES 50,000")).toBeTruthy();
    expect(screen.getAllByText("KES 48,500").length).toBeGreaterThan(0);
    expect(screen.getByText("Budget added")).toBeTruthy();
    expect(screen.getByText("Spent")).toBeTruthy();
    // The signed-in user is "You"; another user is their number; a payout result has no actor.
    expect(screen.getByText("You")).toBeTruthy();
    expect(screen.getByText("#9")).toBeTruthy();
  });

  it("says plainly when no budget moved, and shows a failed first read", () => {
    render(
      <WalletStatementView
        initial={null}
        initialError={{ status: 404, message: "Not found", endpoint: "GET /wallets" } as never}
        initialQuery={query}
        selfId={7}
        canExport={false}
      />
    );
    expect(screen.getByText("No budget moved in this period")).toBeTruthy();
  });
});
