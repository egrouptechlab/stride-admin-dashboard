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
import { STALE_MESSAGE } from "@/lib/api/action-result";
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import {
  allocateCaseAction,
  loadAllocationOptionsAction,
  loadSuspensePageAction,
  reverseCaseAction,
  takeCaseAction,
  writeOffCaseAction,
} from "./suspense-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const versionOf = (id: number) =>
  getMockStore().suspense_case.find((row) => row.id === id)!.updated_at;
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("suspense actions (COL-04)", () => {
  it("refuse resolving without psp.suspense.resolve, before any API call", async () => {
    signInAs("samuel.kariuki"); // the CEO reads, changes nothing
    const common = { caseId: 1, updatedAt: versionOf(1), idempotencyKey: key() };
    expect(
      await allocateCaseAction({ ...common, merchantServiceId: 1, note: "Acme invoice" })
    ).toMatchObject({ resultCode: 403 });
    expect(await reverseCaseAction({ ...common, note: "Refund it" })).toMatchObject({
      resultCode: 403,
    });
    expect(await writeOffCaseAction({ ...common, reason: "Too small" })).toMatchObject({
      resultCode: 403,
    });
    expect(await loadAllocationOptionsAction(1, "")).toMatchObject({ success: false });
    signInAs("john.doe"); // an Admin: no collections access
    expect(await takeCaseAction({ ...common, note: "Mine" })).toMatchObject({ resultCode: 403 });
    expect(await loadSuspensePageAction({})).toMatchObject({ success: false });
    expect(sessionApi.calls).toBe(0);
  });

  it("refuse a short note, a missing key or a bad id in the portal", async () => {
    signInAs("faith.njeri");
    const base = { caseId: 1, updatedAt: versionOf(1), idempotencyKey: key() };
    expect(await takeCaseAction({ ...base, note: "ok" })).toMatchObject({
      resultCode: 422,
      fieldErrors: { note: "Use at least 3 characters" },
    });
    expect(
      (await takeCaseAction({ ...base, note: "Calling back", idempotencyKey: "x" })).resultCode
    ).toBe(422);
    expect((await takeCaseAction({ ...base, caseId: -1, note: "Calling back" })).resultCode).toBe(
      422
    );
    expect(sessionApi.calls).toBe(0);
  });

  it("let an agent take an open case", async () => {
    signInAs("faith.njeri");
    const reply = await takeCaseAction({
      caseId: 1,
      note: "Calling the customer",
      updatedAt: versionOf(1),
      idempotencyKey: key(),
    });
    expect(reply).toMatchObject({ success: true });
    expect(getMockStore().suspense_case.find((row) => row.id === 1)!.status).toBe("IN_REVIEW");
  });

  it("let a supervisor allocate, and pass the BFF's refusal through with its code", async () => {
    signInAs("daniel.kiprop");
    expect(
      await allocateCaseAction({
        caseId: 2,
        merchantServiceId: 1,
        note: "Acme invoice 77",
        updatedAt: versionOf(2),
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: false, message: expect.stringContaining("(NO_RECEIVED_PAYMENT)") });
    expect(
      await allocateCaseAction({
        caseId: 1,
        merchantServiceId: 1,
        note: "Acme invoice 1190",
        updatedAt: versionOf(1),
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: true });
  });

  it("say when the case changed since it was read", async () => {
    signInAs("daniel.kiprop");
    expect(
      await writeOffCaseAction({
        caseId: 2,
        reason: "Cents can't be paid",
        updatedAt: "2020-01-01T00:00:00.000Z",
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 409, message: STALE_MESSAGE });
  });

  it("load the queue with its tab totals and the allocation picker", async () => {
    signInAs("daniel.kiprop");
    const page = await loadSuspensePageAction({ status: "OPEN" });
    expect(page.data).toMatchObject({
      totals: { OPEN: 2, IN_REVIEW: 1, REVERSAL_PENDING: 1, CLOSED: 1 },
    });
    expect(page.data?.items.every((row) => row.status === "OPEN")).toBe(true);
    expect(page.data?.items.find((row) => row.id === 2)?.amount).toBe("1500.50");
    const options = await loadAllocationOptionsAction(1, "acme");
    expect(options.data?.map((row) => row.serviceCode)).toEqual(["ACME_SHOP"]);
  });
});
