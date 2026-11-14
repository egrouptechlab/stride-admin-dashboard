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
import { completeSweepAction, fundFloatAction, startSweepAction } from "./float-actions";

// FIN-07 actions: psp.float.fund first (no BFF call), then the amount and text rules on their
// fields, then the ledger's refusals passed through with their codes.

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const key = () => crypto.randomUUID();
const accountOf = (type: string) =>
  getMockStore().ledger_account.find(
    (row) =>
      row.account_type === type &&
      (type !== "COLLECTION_CLEARING" || BigInt(row.balance) > BigInt(1000))
  )!;
const funding = () => ({
  floatAccountId: accountOf("PAYOUT_FLOAT").id,
  amount: "500,000",
  reference: "FT2631800017",
  description: "Top-up from the operating account",
  idempotencyKey: key(),
});
const sweep = (amount = "200000") => ({
  clearingAccountId: accountOf("COLLECTION_CLEARING").id,
  amount,
  reference: "FT2631700042",
  description: "Weekly sweep",
  idempotencyKey: key(),
});

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("funding the float", () => {
  it("refuses anyone without psp.float.fund before calling the BFF", async () => {
    signInAs("samuel.kariuki");
    expect(await fundFloatAction(funding())).toMatchObject({ success: false, resultCode: 403 });
    expect(sessionApi.calls).toBe(0);
  });

  it("puts a fractional amount and short text on their fields before calling the BFF", async () => {
    signInAs("peter.omondi");
    const reply = await fundFloatAction({
      ...funding(),
      amount: "12.50",
      reference: "x",
      description: " ",
    });
    expect(reply.resultCode).toBe(422);
    expect(Object.keys(reply.fieldErrors ?? {}).sort()).toEqual([
      "amount",
      "description",
      "reference",
    ]);
    expect(sessionApi.calls).toBe(0);
  });

  it("posts with the amount ungrouped, returning the entry's id", async () => {
    signInAs("peter.omondi");
    const reply = await fundFloatAction(funding());
    expect(reply).toMatchObject({ success: true, resultCode: 201 });
    const entry = getMockStore().ledger_entry.find(
      (row) => row.ledger_entry_id === reply.data!.id
    )!;
    expect(entry).toMatchObject({ entry_type: "FLOAT_FUNDING", amount: "500000" });
  });

  it("shows the ledger's refusal with its code", async () => {
    signInAs("peter.omondi");
    const input = funding();
    getMockStore().ledger_account.find((row) => row.id === input.floatAccountId)!.status = "FROZEN";
    expect((await fundFloatAction(input)).message).toContain("(ACCOUNT_NOT_ACTIVE)");
  });
});

describe("sweeps", () => {
  it("refuse anyone without psp.float.fund before calling the BFF", async () => {
    signInAs("samuel.kariuki");
    expect((await startSweepAction(sweep())).resultCode).toBe(403);
    expect(
      (
        await completeSweepAction({
          sweepId: 1,
          floatAccountId: 1,
          amount: "1",
          description: "Landed",
          idempotencyKey: key(),
        })
      ).resultCode
    ).toBe(403);
    expect(sessionApi.calls).toBe(0);
  });

  it("start, returning the sweep's id, and show an overdraft with its code", async () => {
    signInAs("peter.omondi");
    const started = await startSweepAction(sweep());
    expect(started).toMatchObject({ success: true, resultCode: 201 });
    expect(started.data!.id).toBeGreaterThan(0);
    const clearing = accountOf("COLLECTION_CLEARING");
    const tooMuch = await startSweepAction(sweep(String(BigInt(clearing.balance) + BigInt(1))));
    expect(tooMuch.message).toContain("(ck_la_no_overdraft)");
  });

  it("complete with what landed, and put an amount over what was sent on its field", async () => {
    signInAs("peter.omondi");
    const id = (await startSweepAction(sweep())).data!.id;
    const input = {
      sweepId: id,
      floatAccountId: accountOf("PAYOUT_FLOAT").id,
      description: "Landed in the B2C float",
    };
    const over = await completeSweepAction({ ...input, amount: "200001", idempotencyKey: key() });
    expect(over.resultCode).toBe(422);
    expect(over.fieldErrors?.amount).toBeTruthy();
    const done = await completeSweepAction({ ...input, amount: "199850", idempotencyKey: key() });
    expect(done).toMatchObject({ success: true, resultCode: 201 });
  });
});
