import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { eatToday } from "@/lib/time";
import { loadPayoutDashboardAction } from "./dashboard-actions";
import { payoutAttention } from "./dashboard-attention";

// PAY-11 "Needs attention": every "now" figure is a row here, opening the screen that deals with
// it; nothing is repeated in a panel lower down.

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const load = async () => {
  signInAs("mercy.wambui");
  const reply = await loadPayoutDashboardAction({ fromDay: eatToday(), toDay: eatToday() });
  return reply.data!;
};

beforeEach(() => resetMockStore());

describe("payouts needing attention", () => {
  it("has a row for each attention reason, opening PAY-04 on it", async () => {
    const data = await load();
    const items = payoutAttention(data);
    for (const reason of ["UNKNOWN", "STUCK", "RETRYABLE"] as const) {
      const row = items.find((item) => item.id === reason)!;
      expect(row.href).toBe(`/payouts/attention?reason=${reason}`);
      expect(row.value).toBe(data.attention[reason]);
      expect(row.waiting).toBe(data.attention[reason] > 0);
    }
  });

  it("counts staff approvals and names how many wait in merchants' own queues", async () => {
    const data = await load();
    const row = payoutAttention(data).find((item) => item.id === "approvals")!;
    expect(row.value).toBe(data.approvals.STAFF.count);
    if (data.approvals.MERCHANT.count)
      expect(row.detail).toContain(`${data.approvals.MERCHANT.count} more`);
  });

  it("names the merchant with the most dead webhooks", async () => {
    const data = await load();
    const row = payoutAttention({
      ...data,
      webhooks: {
        failed: 1,
        dead: 4,
        byMerchant: [
          { merchantId: 1, merchantName: "Pwani Water", failed: 1, dead: 1 },
          { merchantId: 2, merchantName: "Baraka Hardware", failed: 0, dead: 3 },
        ],
      },
    }).find((item) => item.id === "webhooks")!;
    expect(row.detail).toContain("Baraka Hardware (3)");
  });
});
