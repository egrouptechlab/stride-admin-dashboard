import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const sessionApi = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/api/session-api", async (original) => {
  const actual = await original<typeof import("@/lib/api/session-api")>();
  return {
    ...actual,
    withSessionApi: (async (...args: Parameters<typeof actual.withSessionApi>) => {
      sessionApi.calls += 1;
      return actual.withSessionApi(...args);
    }) as typeof actual.withSessionApi,
  };
});
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { loadScreeningPageAction, reviewScreeningAction } from "./screening-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const screeningOf = (reference: string, type: string) => {
  const store = getMockStore();
  const payout = store.payout.find((row) => row.client_reference === reference)!;
  return store.payout_screening.find(
    (row) => row.payout_id === payout.id && row.screening_type === type
  )!.id;
};

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("screening review actions (PAY-05)", () => {
  it("load the open results for payout viewers, a known state only", async () => {
    signInAs("brian.otieno");
    expect((await loadScreeningPageAction({ state: "OPEN" })).success).toBe(false);
    signInAs("faith.njeri");
    expect((await loadScreeningPageAction({ state: "ALL" as "OPEN" })).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
    const page = await loadScreeningPageAction({ state: "OPEN" });
    expect(page.data!.items.length).toBeGreaterThan(0);
    expect(page.data!.items.every((row) => !row.canReview)).toBe(true);
  });

  it("refuse without psp.screening.review, without a note, or with a bad outcome, before any API call", async () => {
    signInAs("mercy.wambui");
    const id = screeningOf("MM-SUP-0101", "PEP");
    expect(
      await reviewScreeningAction({
        id,
        outcome: "FALSE_POSITIVE",
        note: "Fine",
        idempotencyKey: crypto.randomUUID(),
      })
    ).toMatchObject({ success: false, resultCode: 403 });
    signInAs("joseph.mwangi");
    expect(
      await reviewScreeningAction({
        id,
        outcome: "FALSE_POSITIVE",
        note: " ",
        idempotencyKey: crypto.randomUUID(),
      })
    ).toMatchObject({ success: false, fieldErrors: { note: expect.any(String) } });
    expect(
      (
        await reviewScreeningAction({
          id,
          outcome: "MAYBE",
          note: "Hmm",
          idempotencyKey: crypto.randomUUID(),
        })
      ).success
    ).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("pass four eyes through, and close a result", async () => {
    signInAs("joseph.mwangi");
    const own = await reviewScreeningAction({
      id: screeningOf("ACME-STAFF-0518", "SANCTIONS"),
      outcome: "FALSE_POSITIVE",
      note: "Different entity",
      idempotencyKey: crypto.randomUUID(),
    });
    expect(own).toMatchObject({ success: false, resultCode: 403 });
    expect(own.message).toContain("FOUR_EYES");
    const ok = await reviewScreeningAction({
      id: screeningOf("MM-SUP-0101", "PEP"),
      outcome: "FALSE_POSITIVE",
      note: "Utility company, not the listed person",
      idempotencyKey: crypto.randomUUID(),
    });
    expect(ok.success).toBe(true);
  });
});
