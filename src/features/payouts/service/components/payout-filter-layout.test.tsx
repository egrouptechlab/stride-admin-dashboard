import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { chooseOption } from "@/test/searchable-select";
import { defaultPayoutQuery } from "../model";
import { PayoutsMade } from "./payouts-made";

vi.mock("../made-export-actions", () => ({ exportPayoutsMadeAction: vi.fn() }));
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace }),
}));
afterEach(() => {
  cleanup();
  replace.mockClear();
});

it("shows payout filters from the URL inline and applies changes without dropping the others", async () => {
  render(
    <PayoutsMade
      report={{ page: { records: [], page: 2, size: 10, total: 0 }, totals: [] }}
      error={null}
      merchants={[]}
      canExport={false}
      query={{
        ...defaultPayoutQuery(),
        page: 2,
        payoutType: "REFUND",
        destinationType: "TILL",
      }}
    />
  );
  expect(screen.queryByText(/Active advanced filters/)).toBeNull();
  expect(screen.queryByText("Source account")).toBeNull();
  await chooseOption("Type", "reversal", "Reversal");
  await waitFor(() => expect(replace).toHaveBeenCalled());
  const url = new URL(replace.mock.calls[0][0], "http://localhost");
  expect(url.pathname).toBe("/payouts/made");
  expect(url.searchParams.get("payoutType")).toBe("REVERSAL");
  expect(url.searchParams.get("destinationType")).toBe("TILL");
  expect(url.searchParams.has("page")).toBe(false);
});
