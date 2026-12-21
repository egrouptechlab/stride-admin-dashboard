import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { chooseOption } from "@/test/searchable-select";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const load = vi.hoisted(() => vi.fn());
vi.mock("@/features/finance/service/actions", () => ({ loadHoldsAction: load }));
vi.mock("@/features/finance/service/export-actions", () => ({ exportHoldsAction: vi.fn() }));
vi.mock("@/features/collections/service/actions", () => ({
  loadChargeReportAction: load,
  loadLookupPageAction: load,
  loadListCountsAction: vi.fn(async () => ({ success: false, message: "" })),
}));
vi.mock("@/features/collections/service/charge-report-export-actions", () => ({
  exportChargeReportAction: vi.fn(),
}));
vi.mock("@/features/collections/service/lookup-export-actions", () => ({
  exportLookupAction: vi.fn(),
}));

import { ChargeReport } from "@/features/collections/service/components/charge-report";
import { ServiceRegister } from "@/features/collections/service/components/service-register";
import { defaultChargeReportQuery, defaultListQuery } from "@/features/collections/service/model";
import { HoldsRegister } from "@/features/finance/service/components/holds-register";
import { defaultHoldsQuery } from "@/features/finance/service/model";

const paged = { pageNumber: 1, pageSize: 10, totalRecords: 60, totalPages: 6 };

beforeEach(() => {
  load.mockReset();
  load.mockResolvedValue({ success: false, message: "not needed here" });
});
afterEach(cleanup);

/* The pager reports a new size and then asks for page 1, before the list renders again. */
describe("changing the rows per page on a live list", () => {
  it.each([
    [
      "holds",
      <HoldsRegister
        key="holds"
        initial={{ page: { records: [], ...paged }, totalsByStatus: {}, amountByCurrency: [] }}
        initialError={null}
        initialQuery={{ ...defaultHoldsQuery(), page: 2 }}
        canExport={false}
      />,
    ],
    [
      "collection charges",
      <ChargeReport
        key="charges"
        initial={{ records: [], ...paged, totals: [] }}
        initialError={null}
        initialQuery={{ ...defaultChargeReportQuery(), page: 2 }}
        merchants={[]}
        chargeTypes={[]}
        canExport={false}
      />,
    ],
    [
      "payment requests",
      <ServiceRegister
        key="requests"
        initial={{ rows: [], total: 60 } as never}
        initialCounts={null}
        initialError={null}
        initialQuery={{ ...defaultListQuery("requests"), page: 2 }}
        paybills={[]}
        canExport={false}
      />,
    ],
  ])("keeps the new size and starts again from page 1: %s", async (_name, list) => {
    render(list);
    await chooseOption("Rows per page", "100", "100");
    await waitFor(() => expect(load).toHaveBeenCalled());
    expect(load.mock.lastCall?.[0]).toMatchObject({ page: 1, pageSize: 100 });
  });
});
