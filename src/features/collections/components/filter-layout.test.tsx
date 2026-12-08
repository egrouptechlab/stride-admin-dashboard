import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { chooseOption } from "@/test/searchable-select";
import { PaymentRegister } from "./registers";

const loadPayments = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../actions", () => ({
  loadPaymentsPageAction: loadPayments,
  loadPushesPageAction: vi.fn(),
  loadRequestsPageAction: vi.fn(),
}));
afterEach(() => {
  cleanup();
  loadPayments.mockReset();
});

it("preserves linked filters when changing an advanced payment filter", async () => {
  const page = {
    items: [],
    page: 1,
    pageSize: 10,
    totalItems: 0,
    totalPages: 0,
    totals: {},
    unposted: 0,
    money: { received: [], unposted: [] },
  };
  loadPayments.mockResolvedValue({ success: true, data: page });
  render(
    <PaymentRegister
      initial={page}
      initialQuery={{
        page: 2,
        pageSize: 10,
        merchantId: 7,
        currency: "KES",
        paybillId: 2,
        source: "PUSH",
        posted: "no",
      }}
      merchantName="Example merchant"
      paybills={[
        {
          id: 2,
          shortcode: "123456",
          name: "Example",
          accountType: "PAYBILL",
          providerName: "Provider",
          currency: "KES",
          status: "ACTIVE",
        },
      ]}
    />
  );
  expect(
    screen.getByText("Active advanced filters: Paybill, Source, Posted to the ledger")
  ).toBeTruthy();
  expect(screen.getByText("Example merchant")).toBeTruthy();
  expect(screen.getByText("KES")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "More filters (3)" }));
  await chooseOption("Source", "c2b", "Paybill (C2B)");
  await waitFor(() =>
    expect(loadPayments).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 1,
        merchantId: 7,
        currency: "KES",
        paybillId: 2,
        source: "C2B",
        posted: "no",
      })
    )
  );
});
