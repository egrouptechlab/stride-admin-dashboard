import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { eatToday } from "@/lib/time";
import { loadDashboardAction } from "./dashboard-actions";
import { collectionsAttention } from "./dashboard-attention";

// COL-08 "Needs attention": the unposted payments and failing webhooks are rows here, with the
// oldest and the worst named, instead of panels further down.

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const load = async () => {
  signInAs("faith.njeri");
  const reply = await loadDashboardAction({ fromDay: eatToday(), toDay: eatToday() });
  return reply.data!;
};

beforeEach(() => resetMockStore());

describe("collections needing attention", () => {
  it("counts unposted payments and says how old the oldest is", async () => {
    const data = await load();
    const row = collectionsAttention({
      ...data,
      unposted: {
        count: 2,
        oldest: [
          {
            publicId: "p1",
            receipt: "SJK6P2XY4T",
            amount: "2600",
            currency: "KES",
            receivedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
          },
        ],
      },
    }).find((item) => item.id === "unposted")!;
    expect(row.value).toBe(2);
    expect(row.waiting).toBe(true);
    expect(row.detail).toBe("The oldest was received 3 hours ago");
  });

  it("names the merchant with the most dead webhooks", async () => {
    const data = await load();
    const row = collectionsAttention({
      ...data,
      webhooks: {
        failed: 0,
        dead: 2,
        byMerchant: [{ merchantId: 5, merchantName: "Pwani Water", failed: 0, dead: 2 }],
      },
    }).find((item) => item.id === "webhooks")!;
    expect(row.detail).toContain("Pwani Water (2)");
  });
});
