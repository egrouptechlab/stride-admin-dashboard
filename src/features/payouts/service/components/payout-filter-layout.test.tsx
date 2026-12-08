import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { chooseOption } from "@/test/searchable-select";
import { defaultPayoutQuery } from "../model";
import { PayoutsMade } from "./payouts-made";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace }),
}));
afterEach(() => {
  cleanup();
  replace.mockClear();
});

it("keeps payout filters from the URL visible and applies changes without dropping the others", async () => {
  render(
    <PayoutsMade
      report={{ page: { records: [], page: 2, size: 10, total: 0 }, totals: [] }}
      error={null}
      merchants={[]}
      query={{
        ...defaultPayoutQuery(),
        page: 2,
        payoutType: "REFUND",
        destinationType: "TILL",
        payoutAccountIdentifier: "123",
      }}
    />
  );
  expect(screen.getByText("Active advanced filters: Type, Paid to, Source account")).toBeTruthy();
  expect(screen.queryByRole("combobox", { name: "Type" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "More filters (3)" }));
  await chooseOption("Type", "reversal", "Reversal");
  await waitFor(() => expect(replace).toHaveBeenCalled());
  const url = new URL(replace.mock.calls[0][0], "http://localhost");
  expect(url.pathname).toBe("/payouts/made");
  expect(url.searchParams.get("payoutType")).toBe("REVERSAL");
  expect(url.searchParams.get("destinationType")).toBe("TILL");
  expect(url.searchParams.get("payoutAccountIdentifier")).toBe("123");
  expect(url.searchParams.has("page")).toBe(false);
});
