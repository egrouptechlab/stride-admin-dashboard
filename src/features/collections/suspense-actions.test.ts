import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const fakes = vi.hoisted(() => ({
  suspenseCases: vi.fn(),
  allocationOptions: vi.fn(),
  actOnCase: vi.fn(),
}));
vi.mock("./api", () => ({ createCollectionsApi: () => fakes }));
import { STALE_MESSAGE } from "@/lib/api/action-result";
import { signInAs } from "@/test/session";
import {
  allocateCaseAction,
  loadAllocationOptionsAction,
  loadSuspensePageAction,
  reverseCaseAction,
  takeCaseAction,
  writeOffCaseAction,
} from "./suspense-actions";

const key = () => crypto.randomUUID();
const ok = { resultCode: 200, success: true, message: "OK", data: { id: 1 } };

beforeEach(() => {
  for (const fake of Object.values(fakes)) fake.mockReset();
  fakes.actOnCase.mockResolvedValue(ok);
});

describe("suspense actions (COL-04)", () => {
  it("refuse resolving without backoffice.suspense.resolve, before any API call", async () => {
    signInAs("samuel.kariuki"); // the CEO reads, changes nothing
    const common = { caseId: 1, updatedAt: "2026-01-01T00:00:00Z", idempotencyKey: key() };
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
    expect(fakes.actOnCase).not.toHaveBeenCalled();
    expect(fakes.suspenseCases).not.toHaveBeenCalled();
    expect(fakes.allocationOptions).not.toHaveBeenCalled();
  });

  it("refuse a short note, a missing key or a bad id in the portal", async () => {
    signInAs("faith.njeri");
    const base = { caseId: 1, updatedAt: "2026-01-01T00:00:00Z", idempotencyKey: key() };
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
    expect(fakes.actOnCase).not.toHaveBeenCalled();
  });

  it("let an agent take an open case", async () => {
    signInAs("faith.njeri");
    const reply = await takeCaseAction({
      caseId: 1,
      note: "Calling the customer",
      updatedAt: "2026-01-01T00:00:00Z",
      idempotencyKey: key(),
    });
    expect(reply).toMatchObject({ success: true });
    expect(fakes.actOnCase).toHaveBeenCalledWith(
      1,
      "take",
      { note: "Calling the customer", updated_at: "2026-01-01T00:00:00Z" },
      expect.any(String)
    );
  });

  it("let a supervisor allocate, and pass the BFF's refusal through with its code", async () => {
    signInAs("daniel.kiprop");
    fakes.actOnCase.mockResolvedValueOnce({
      resultCode: 409,
      success: false,
      message: "This case has no received payment to allocate",
      data: null,
      errorCode: "NO_RECEIVED_PAYMENT",
    });
    expect(
      await allocateCaseAction({
        caseId: 2,
        merchantServiceId: 1,
        note: "Acme invoice 77",
        updatedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: false, message: expect.stringContaining("(NO_RECEIVED_PAYMENT)") });
    fakes.actOnCase.mockResolvedValueOnce(ok);
    expect(
      await allocateCaseAction({
        caseId: 1,
        merchantServiceId: 1,
        note: "Acme invoice 1190",
        updatedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: true });
  });

  it("say when the case changed since it was read", async () => {
    signInAs("daniel.kiprop");
    fakes.actOnCase.mockResolvedValue({
      resultCode: 409,
      success: false,
      message: "Stale",
      data: null,
      errorCode: "STALE_VERSION",
    });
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
    fakes.suspenseCases.mockResolvedValue({
      items: [{ id: 2, status: "OPEN", amount: "1500.50" }],
      totals: { OPEN: 2, IN_REVIEW: 1, REVERSAL_PENDING: 1, CLOSED: 1 },
    });
    const page = await loadSuspensePageAction({ status: "OPEN" });
    expect(page.data).toMatchObject({
      totals: { OPEN: 2, IN_REVIEW: 1, REVERSAL_PENDING: 1, CLOSED: 1 },
    });
    expect(page.data?.items.every((row) => row.status === "OPEN")).toBe(true);
    expect(page.data?.items.find((row) => row.id === 2)?.amount).toBe("1500.50");
    fakes.allocationOptions.mockResolvedValue([{ serviceCode: "ACME_SHOP" }]);
    const options = await loadAllocationOptionsAction(1, "acme");
    expect(options.data?.map((row) => row.serviceCode)).toEqual(["ACME_SHOP"]);
    expect(fakes.allocationOptions).toHaveBeenCalledWith(1, "acme");
  });
});
