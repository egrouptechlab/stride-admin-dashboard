// @vitest-environment node
// Server Actions run in Node, whose File has arrayBuffer() (jsdom's does not).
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
import { cancelBatchAction, loadBatchesPageAction, uploadBatchAction } from "./batch-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const HEADER =
  "client_reference,destination_type,recipient_name,phone_number,bank_code,account_number,shortcode,account_reference,amount,purpose,narration";
const GOOD = `${HEADER}\nSAL-1,MOBILE_MONEY,Wanjiku Kamau,0711223344,,,,,15000,SALARY,`;
const form = (fields: Record<string, string>, file?: File) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  if (file) data.set("file", file);
  return data;
};
const csv = (text: string, name = "payroll.csv", type = "text/csv") =>
  new File([text], name, { type });
const base = () => ({
  merchantId: "4",
  clientBatchReference: "MBOGA-NOV-W3",
  currency: "KES",
  idempotencyKey: crypto.randomUUID(),
});

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("bulk payout file actions (PAY-02)", () => {
  it("load the list for payout viewers, refusing unknown filters before any API call", async () => {
    signInAs("john.doe");
    expect((await loadBatchesPageAction({})).success).toBe(false);
    signInAs("samuel.kariuki");
    expect(
      (await loadBatchesPageAction({ sort: { by: "file", order: "asc" } } as never)).success
    ).toBe(false);
    expect(sessionApi.calls).toBe(0);
    const page = await loadBatchesPageAction({});
    expect(page.success).toBe(true);
    expect(page.data!.items.length).toBeGreaterThan(0);
    expect(page.data!.items.every((row) => /^\d+$/.test(row.totalAmount))).toBe(true);
  });

  it("refuse an upload without psp.payout.upload, before any API call", async () => {
    signInAs("samuel.kariuki");
    expect(await uploadBatchAction(form(base(), csv(GOOD)))).toMatchObject({
      success: false,
      resultCode: 403,
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("check the file here before sending: present, CSV, at most 5 MB", async () => {
    signInAs("mercy.wambui");
    expect((await uploadBatchAction(form(base()))).fieldErrors).toMatchObject({
      file: expect.any(String),
    });
    expect(
      (await uploadBatchAction(form(base(), csv(GOOD, "payroll.xlsx", "application/vnd.ms-excel"))))
        .fieldErrors
    ).toMatchObject({
      file: expect.any(String),
    });
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.csv", { type: "text/csv" });
    expect((await uploadBatchAction(form(base(), big))).fieldErrors).toMatchObject({
      file: expect.any(String),
    });
    expect(
      (await uploadBatchAction(form({ ...base(), clientBatchReference: "x" }, csv(GOOD))))
        .fieldErrors
    ).toMatchObject({
      clientBatchReference: expect.any(String),
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("upload a file and hand back the batch, or the BFF's refusal with the existing batch", async () => {
    signInAs("mercy.wambui");
    const first = await uploadBatchAction(form(base(), csv(GOOD)));
    expect(first.success).toBe(true);
    expect(first.data).toMatchObject({ publicId: expect.any(String), status: "PENDING_APPROVAL" });
    const again = await uploadBatchAction(
      form({ ...base(), clientBatchReference: "MBOGA-OTHER" }, csv(GOOD))
    );
    expect(again).toMatchObject({ success: false, resultCode: 409 });
    expect(again.message).toContain("DUPLICATE_FILE");
    expect(again.data).toMatchObject({ existing: { publicId: first.data!.publicId } });
  });

  it("cancel with a reason and the version seen, only with psp.payout.upload", async () => {
    signInAs("mercy.wambui");
    const batch = (await uploadBatchAction(form(base(), csv(GOOD)))).data!;
    const row = () =>
      getMockStore().payout_batch.find((candidate) => candidate.public_id === batch.publicId)!;
    const input = {
      publicId: batch.publicId,
      reason: "",
      updatedAt: row().updated_at,
      idempotencyKey: crypto.randomUUID(),
    };
    expect((await cancelBatchAction(input)).fieldErrors).toMatchObject({
      reason: expect.any(String),
    });
    signInAs("samuel.kariuki");
    expect((await cancelBatchAction({ ...input, reason: "Wrong week" })).resultCode).toBe(403);
    signInAs("mercy.wambui");
    expect((await cancelBatchAction({ ...input, reason: "Wrong week" })).success).toBe(true);
    expect(row().status).toBe("CANCELLED");
  });
});
