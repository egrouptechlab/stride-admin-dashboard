import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
  requireSession: vi.fn(async () => ({ user: { id: 7 } })),
}));

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/lib/auth/catalog";
import {
  decideAdjustmentAction,
  loadAdjustmentAction,
  loadAdjustmentsPageAction,
  prepareAdjustmentAction,
  reverseEntryAction,
} from "./adjustment-actions";
import type { AdjustmentDraft } from "./adjustments";

/*
 * FIN-06 actions through the real finance-service client and transport against a fake fetch, so
 * Finance's own shapes (LedgerAdjustmentView, the error envelope) are what the schemas read.
 * Amounts are JSON numbers, as Jackson writes BigDecimal; times are UTC without a zone.
 */

const adjustmentId = "3f2a9c10-6f54-4a0a-8a11-3c1c1f4b7d20";
const reference = "0b9e2f0e-6f54-4a0a-8a11-3c1c1f4b7d21";

const view = (status: string, proposedBy = 7, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    adjustmentId,
    reference,
    sourceReference: "received_payment:8812",
    description: "Fee charged twice",
    currency: "KES",
    totalAmount: 500.0,
    reversesEntryId: null,
    status,
    proposedBy,
    decidedBy: null,
    rejectionReason: null,
    journalEntryId: null,
    createdAt: "2026-12-09T07:30:00",
    updatedAt: "2026-12-09T07:30:00",
    lines: [
      {
        accountId: 5,
        accountName: "FEE_REVENUE ",
        accountType: "FEE_REVENUE",
        balance: 12000.0,
        accountStatus: "ACTIVE",
        debit: 500.0,
        credit: 0.0,
      },
      {
        accountId: 6,
        accountName: "MERCHANT_AVAILABLE 50",
        accountType: "MERCHANT_AVAILABLE",
        balance: 0.0,
        accountStatus: "FROZEN",
        debit: 0.0,
        credit: 500.0,
      },
    ],
    ...extra,
  });

const ok = (payload: string) =>
  new Response(`{"resultCode":200,"success":true,"message":"OK","payload":${payload}}`, {
    status: 200,
  });
const refused = (status: number, errorCode: string, message: string) =>
  new Response(JSON.stringify({ resultCode: status, success: false, errorCode, message }), {
    status,
  });

let fetchMock: ReturnType<typeof vi.fn>;
const answer = (response: Response) => fetchMock.mockImplementation(async () => response);
const sent = (call = 0) => {
  const [url, init] = fetchMock.mock.calls[call] as unknown as [URL, RequestInit];
  return {
    url: url.toString(),
    headers: init.headers as Record<string, string>,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
  };
};

const draft = (credit = "500"): AdjustmentDraft => ({
  currency: "KES",
  description: " Fee charged twice ",
  source_reference: "received_payment:8812",
  lines: [
    { accountId: 5, debit: "500", credit: "" },
    { accountId: 6, debit: "", credit },
  ],
});

beforeEach(() => {
  can.codes = new Set();
  vi.stubEnv("FINANCE_SERVICE_BASE_URL", "https://finance.test");
  vi.stubEnv("FINANCE_SERVICE_OPS_TOKEN", "ops-token");
  fetchMock = vi.fn(async () => ok(view("PENDING_APPROVAL")));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.mocked(revalidatePath).mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("preparing an adjustment", () => {
  it("refuses anyone without backoffice.ledger.adjust before calling Finance", async () => {
    const reply = await prepareAdjustmentAction({ draft: draft(), idempotencyKey: reference });
    expect(reply).toMatchObject({ success: false, resultCode: 403, adjustmentId: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("puts the editor's problems on their fields before calling Finance", async () => {
    can.codes = new Set([PERMISSIONS.ledgerAdjust]);
    const reply = await prepareAdjustmentAction({ draft: draft("400"), idempotencyKey: reference });
    expect(reply.resultCode).toBe(422);
    expect(reply.fieldErrors).toEqual({ lines: "Debits and credits differ by KES 100" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the signed-in user, the submission as the reference, and whole-unit numbers", async () => {
    can.codes = new Set([PERMISSIONS.ledgerAdjust]);
    const reply = await prepareAdjustmentAction({ draft: draft(), idempotencyKey: reference });

    expect(reply).toMatchObject({ success: true, adjustmentId });
    expect(reply.message).toBe("ADJ-3F2A9C10 is waiting for approval");
    const request = sent();
    expect(request.url).toBe("https://finance.test/ops/adjustments");
    expect(request.headers["X-User-Id"]).toBe("7");
    expect(request.headers["X-Finance-Ops-Token"]).toBe("ops-token");
    expect(request.body).toEqual({
      reference,
      sourceReference: "received_payment:8812",
      description: "Fee charged twice",
      currency: "KES",
      lines: [
        { accountId: 5, debit: 500 },
        { accountId: 6, credit: 500 },
      ],
    });
    expect(revalidatePath).toHaveBeenCalledWith("/finance/adjustments", "layout");
  });
});

describe("deciding", () => {
  beforeEach(() => {
    can.codes = new Set([PERMISSIONS.ledgerAdjust]);
  });

  it("approves by posting to Finance's approve route", async () => {
    answer(ok(view("POSTED", 8, { decidedBy: 7, journalEntryId: 4242 })));
    const reply = await decideAdjustmentAction({ adjustmentId, decision: "APPROVED" });
    expect(reply).toMatchObject({ success: true, message: "ADJ-3F2A9C10 is posted" });
    expect(sent().url).toBe(`https://finance.test/ops/adjustments/${adjustmentId}/approve`);
  });

  it("needs a reason to reject, and sends it trimmed", async () => {
    expect(
      await decideAdjustmentAction({ adjustmentId, decision: "REJECTED", reason: " " })
    ).toMatchObject({
      resultCode: 422,
      fieldErrors: { reason: "Give a reason of 3 to 200 characters" },
    });
    answer(ok(view("REJECTED", 8, { decidedBy: 7, rejectionReason: "Wrong account" })));
    await decideAdjustmentAction({ adjustmentId, decision: "REJECTED", reason: " Wrong account " });
    expect(sent().url).toBe(`https://finance.test/ops/adjustments/${adjustmentId}/reject`);
    expect(sent().body).toEqual({ reason: "Wrong account" });
  });

  it("says the preparer can't approve their own, with Finance's code", async () => {
    answer(refused(403, "SAME_ACTOR", "an adjustment must be approved by a different user"));
    const reply = await decideAdjustmentAction({ adjustmentId, decision: "APPROVED" });
    expect(reply).toMatchObject({ success: false, resultCode: 403 });
    expect(reply.message).toBe(
      "You prepared this adjustment; another person in Finance must approve it (SAME_ACTOR)"
    );
  });

  it("refreshes the lists when it was already decided", async () => {
    answer(refused(409, "ADJUSTMENT_NOT_PENDING", "adjustment is no longer awaiting approval"));
    const reply = await decideAdjustmentAction({ adjustmentId, decision: "APPROVED" });
    expect(reply.resultCode).toBe(409);
    expect(revalidatePath).toHaveBeenCalledWith("/finance/adjustments", "layout");
  });
});

describe("reversing an entry", () => {
  it("asks Finance for a reversal waiting for approval, and keeps Finance's refusal", async () => {
    can.codes = new Set([PERMISSIONS.ledgerAdjust]);
    answer(ok(view("PENDING_APPROVAL", 7, { reversesEntryId: 900 })));
    const reply = await reverseEntryAction({
      entryId: 900,
      reason: "Wrong float",
      idempotencyKey: reference,
    });
    expect(reply).toMatchObject({ success: true, adjustmentId });
    expect(sent().url).toBe("https://finance.test/ops/entries/900/reversal");
    expect(sent().body).toEqual({ reference, reason: "Wrong float" });

    answer(refused(409, "ENTRY_NOT_REVERSIBLE", "entry 900 is already reversed"));
    const again = await reverseEntryAction({
      entryId: 900,
      reason: "Wrong float",
      idempotencyKey: reference,
    });
    expect(again.message).toBe("entry 900 is already reversed (ENTRY_NOT_REVERSIBLE)");
  });
});

describe("reading", () => {
  beforeEach(() => {
    can.codes = new Set([PERMISSIONS.ledgerView]);
  });

  it("pages one status and counts every status from Finance's lists", async () => {
    fetchMock.mockImplementation(async (url: URL) =>
      url.toString().includes("status=PENDING_APPROVAL")
        ? ok(`[${view("PENDING_APPROVAL", 8)},${view("PENDING_APPROVAL", 7)}]`)
        : ok("[]")
    );
    const reply = await loadAdjustmentsPageAction({
      status: "PENDING_APPROVAL",
      page: 1,
      pageSize: 1,
    });
    expect(reply.data).toMatchObject({
      totalItems: 2,
      totalPages: 2,
      totals: { PENDING_APPROVAL: 2, POSTED: 0, REJECTED: 0 },
    });
    expect(reply.data!.items[0]).toMatchObject({
      lineCount: 2,
      requestedBy: { name: "Ops user #8" },
    });
  });

  it("reads one from the signed-in user's side, with times in UTC", async () => {
    const reply = await loadAdjustmentAction(adjustmentId);
    expect(reply.data).toMatchObject({
      canDecide: false,
      cannotDecideReason: "You prepared this adjustment",
      requestedBy: { name: "You" },
      createdAt: "2026-12-09T07:30:00Z",
    });
    expect(reply.data!.lines[1].account).toMatchObject({ status: "FROZEN", balance: "0" });
  });

  it("marks a payout return, and reads one without an entry type as an ordinary adjustment", async () => {
    fetchMock.mockResolvedValueOnce(
      ok(view("PENDING_APPROVAL", 8, { entryType: "PAYOUT_RETURNED" }))
    );
    expect((await loadAdjustmentAction(adjustmentId)).data).toMatchObject({ payoutReturn: true });
    fetchMock.mockResolvedValueOnce(ok(view("PENDING_APPROVAL", 8)));
    expect((await loadAdjustmentAction(adjustmentId)).data).toMatchObject({ payoutReturn: false });
  });

  it("treats an unknown id as not found without calling Finance", async () => {
    expect(await loadAdjustmentAction("ADJ-1")).toMatchObject({ success: true, data: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
