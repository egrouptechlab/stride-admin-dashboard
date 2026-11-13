import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRequest } from "../api/transport";

// `/payouts/batches` (contract → Bulk payout files, PAY-02).

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);
const OPERATOR = "mercy.wambui";
const CBO = "kevin.mutua";
const ACME = 1;
const MBOGA = 4;
const PWANI = 5; // collection only: no payouts

const HEADER =
  "client_reference,destination_type,recipient_name,phone_number,bank_code,account_number,shortcode,account_reference,amount,purpose,narration";
const GOOD = [
  HEADER,
  "SAL-NOV-001,MOBILE_MONEY,Wanjiku Kamau,0711223344,,,,,15000,SALARY,November salary",
  "SUP-2231,BANK_ACCOUNT,Kilimo Fresh,,68,0123456789,,,25000,SUPPLIER,Invoice 2231",
  "KPLC-11,PAYBILL,Kenya Power,,,,888880,0042117,3200,SUPPLIER,Power bill",
  "TILL-7,TILL,Kahawa Corner,,,,5512345,,900,OTHER,",
].join("\n");

type Reply = Awaited<ReturnType<typeof handleMockRequest>> & {
  errorCode?: string;
  errors?: { field: string; message: string }[];
};
type Batch = Record<string, unknown> & {
  public_id: string;
  status: string;
  item_count: number;
  total_amount: string;
  updated_at: string;
  validation: { rows: number; invalid_rows: number; errors: Record<string, unknown>[] };
  rejected_by: string | null;
  can_cancel: boolean;
};

function call(
  as: string,
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  extra: { body?: unknown; query?: Record<string, string | number>; key?: string } = {}
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    correlationId: "batches-test",
    token: tokenFor(as),
    body: extra.body,
    query: extra.query,
    idempotencyKey: method === "GET" ? undefined : (extra.key ?? crypto.randomUUID()),
  }) as Promise<Reply>;
}

const file = (text: string, name = "payroll.csv", mime = "text/csv") => ({
  name,
  mime_type: mime,
  size_bytes: Buffer.byteLength(text),
  content_base64: Buffer.from(text).toString("base64"),
});
const upload = (
  body: Partial<{
    merchant_id: number;
    client_batch_reference: string;
    currency: string;
    file: unknown;
  }>,
  as = OPERATOR,
  key?: string
) =>
  call(as, "POST", "/payouts/batches", "/payouts/batches", {
    key,
    body: {
      merchant_id: MBOGA,
      client_batch_reference: "MBOGA-NOV-W3",
      currency: "KES",
      file: file(GOOD),
      ...body,
    },
  });
const detail = async (publicId: string, as = OPERATOR) =>
  (await call(as, "GET", `/payouts/batches/${publicId}`, "/payouts/batches/:publicId"))
    .data as Batch;

beforeEach(() => resetMockStore());

describe("GET /payouts/batches", () => {
  it("needs psp.payout.view and lists newest first with totals per status", async () => {
    expect((await call("john.doe", "GET", "/payouts/batches", "/payouts/batches")).resultCode).toBe(
      403
    );
    const reply = await call("samuel.kariuki", "GET", "/payouts/batches", "/payouts/batches");
    const page = reply.data as {
      items: Batch[];
      totalItems: number;
      totals: Record<string, number>;
    };
    const created = page.items.map((row) => String(row.created_at));
    expect(created).toEqual([...created].sort().reverse());
    expect(Object.values(page.totals).reduce((a, b) => a + b, 0)).toBe(page.totalItems);
  });

  it("summarises a batch's payouts: succeeded, failed and pending, with amounts", async () => {
    const page = (await call(OPERATOR, "GET", "/payouts/batches", "/payouts/batches")).data as {
      items: (Batch & { summary: Record<string, { count: number; amount: string }> })[];
    };
    const acme = page.items.find((row) => row.client_batch_reference === "ACME-NOV-W2")!;
    expect(acme.summary).toEqual({
      succeeded: { count: 1, amount: "1500" },
      failed: { count: 1, amount: "2300" },
      pending: { count: 1, amount: "4100" },
    });
  });
});

describe("POST /payouts/batches", () => {
  it("needs psp.payout.upload", async () => {
    expect((await upload({}, "samuel.kariuki")).resultCode).toBe(403);
  });

  it("uses the exact destination plan and its rounding mode for the fee and ledger hold", async () => {
    const store = getMockStore();
    const catchAll = store.fee_plan.find((row) => row.code === "PAY-STD-KES")!;
    const exact = store.fee_plan.find((row) => row.code === "PAY-BANK-KES")!;
    catchAll.rounding_mode = "DOWN";
    exact.rounding_mode = "UP";
    for (const planId of [catchAll.id, exact.id]) {
      const tier = store.fee_plan_tier.find((row) => row.fee_plan_id === planId)!;
      Object.assign(tier, {
        fixed_fee: "0",
        percent_bps: 5000,
        min_fee: "0",
        max_fee: null,
      });
    }
    store.fee_plan_window.push({
      id: Math.max(0, ...store.fee_plan_window.map((row) => row.id)) + 1,
      service: "PAYOUT",
      organisation_id: MBOGA,
      merchant_service_id: null,
      destination_type: "BANK_ACCOUNT",
      fee_plan_id: exact.id,
      fee_paid_by_customer: false,
      effective_from: "2026-03-01T00:00:00.000Z",
      effective_to: null,
      is_deleted: false,
      created_at: "2026-03-01T00:00:00.000Z",
      updated_at: "2026-03-01T00:00:00.000Z",
    });
    const csv = [HEADER, "ROUND-1,BANK_ACCOUNT,Kilimo Fresh,,68,0123456789,,,1,OTHER,"].join("\n");
    const reply = await upload({
      client_batch_reference: "MBOGA-ROUND-1",
      file: file(csv),
    });
    expect(reply.resultCode).toBe(201);
    const batch = reply.data as Batch;
    const batchRow = store.payout_batch.find((row) => row.public_id === batch.public_id)!;
    const payout = store.payout.find((row) => row.payout_batch_id === batchRow.id)!;
    expect(payout.fee_amount).toBe("1");
    expect(
      store.ledger_hold.find((hold) => hold.hold_reference === `payout:${payout.id}`)?.amount
    ).toBe("2");
  });

  it("creates the payouts of a valid file and sends the batch to the staff approval queue", async () => {
    const reply = await upload({});
    expect(reply.resultCode).toBe(201);
    const batch = reply.data as Batch;
    expect(batch).toMatchObject({
      status: "PENDING_APPROVAL",
      item_count: 4,
      total_amount: "44100",
      source: "FILE_UPLOAD",
      file_name: "payroll.csv",
      created_by: { type: "PLATFORM_STAFF", name: "Mercy Wambui" },
      validation: { rows: 4, invalid_rows: 0, errors: [] },
      can_cancel: true,
    });
    const store = getMockStore();
    const row = store.payout_batch.find((candidate) => candidate.public_id === batch.public_id)!;
    const payouts = store.payout.filter((payout) => payout.payout_batch_id === row.id);
    expect(payouts).toHaveLength(4);
    expect(
      payouts.every(
        (payout) => payout.status === "PENDING_APPROVAL" && payout.origin_system === "BATCH"
      )
    ).toBe(true);
    // Destinations are kept masked; the uploader is the maker, so they can't approve it (PAY-03).
    expect(
      payouts.every((payout) => payout.destination_masked.replace(/\D/g, "").length <= 4)
    ).toBe(true);
    const queue = await call(OPERATOR, "GET", "/payouts/approvals", "/payouts/approvals", {
      query: { pageSize: 100 },
    });
    expect(
      (queue.data as { items: { public_id: string }[] }).items.map((item) => item.public_id)
    ).toContain(batch.public_id);
    expect(
      store.ledger_hold.filter((hold) =>
        payouts.some((payout) => hold.hold_reference === `payout:${payout.id}`)
      )
    ).toHaveLength(4);
  });

  it("goes straight to APPROVED when the merchant has automatic payouts on", async () => {
    // Switching automatic payouts is the CBO's (psp.payout.enable, decided 2026-11-13).
    const setup = (await call(CBO, "GET", `/merchants/${MBOGA}/payout`, "/merchants/:id/payout"))
      .data as { updated_at: string };
    const on = await call(
      CBO,
      "POST",
      `/merchants/${MBOGA}/payout/auto-approval`,
      "/merchants/:id/payout/auto-approval",
      { body: { enabled: true, reason: "Trusted payroll partner", updated_at: setup.updated_at } }
    );
    expect(on.resultCode).toBe(200);
    const batch = (await upload({ client_batch_reference: "MBOGA-AUTO-1" })).data as Batch;
    expect(batch.status).toBe("APPROVED");
  });

  it("rejects the whole file when any row is invalid, saying which row and field", async () => {
    const text = [
      HEADER,
      "OK-1,MOBILE_MONEY,Wanjiku Kamau,0711223344,,,,,15000,SALARY,",
      "BAD-PHONE,MOBILE_MONEY,Juma,12345,,,,,1500,SALARY,",
      "BAD-BANK,BANK_ACCOUNT,Kilimo,,99,0123456789,,,2500,SUPPLIER,",
      "OK-1,TILL,Kahawa,,,,5512345,,abc,OTHER,",
      "BIG,MOBILE_MONEY,Otieno,0722334455,,,,,9000000,SALARY,",
    ].join("\n");
    const reply = await upload({ client_batch_reference: "MBOGA-BAD", file: file(text) });
    expect(reply.resultCode).toBe(201);
    const batch = reply.data as Batch;
    expect(batch).toMatchObject({
      status: "REJECTED",
      rejected_by: "VALIDATION",
      can_cancel: false,
    });
    expect(batch.validation).toMatchObject({ rows: 5, invalid_rows: 4 });
    expect(batch.validation.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 2, field: "phone_number", code: "INVALID_PHONE" }),
        expect.objectContaining({ row: 3, field: "bank_code", code: "UNKNOWN_BANK" }),
        expect.objectContaining({ row: 4, field: "client_reference", code: "DUPLICATE" }),
        expect.objectContaining({ row: 4, field: "amount", code: "INVALID_AMOUNT" }),
        expect.objectContaining({ row: 5, field: "amount", code: "OVER_LIMIT" }),
      ])
    );
    const row = getMockStore().payout_batch.find(
      (candidate) => candidate.public_id === batch.public_id
    )!;
    expect(
      getMockStore().payout.filter((payout) => payout.payout_batch_id === row.id)
    ).toHaveLength(0);
  });

  it("refuses the same file or the same batch reference twice, pointing at the first batch", async () => {
    const first = (await upload({})).data as Batch;
    const sameFile = await upload({ client_batch_reference: "MBOGA-OTHER" });
    expect(sameFile).toMatchObject({ resultCode: 409, errorCode: "DUPLICATE_FILE" });
    expect(sameFile.data).toMatchObject({ existing: { public_id: first.public_id } });
    const sameReference = await upload({
      file: file(`${GOOD}\nNEW-1,TILL,Cafe,,,,5512345,,100,OTHER,`),
    });
    expect(sameReference).toMatchObject({ resultCode: 409, errorCode: "DUPLICATE_REFERENCE" });
    expect(sameReference.data).toMatchObject({
      existing: { client_batch_reference: "MBOGA-NOV-W3" },
    });
  });

  it("refuses files that aren't the template: not CSV, empty, wrong header, too big or too long", async () => {
    expect(
      await upload({ file: file(GOOD, "payroll.xlsx", "application/vnd.ms-excel") })
    ).toMatchObject({
      errorCode: "NOT_CSV",
    });
    expect(await upload({ file: file(HEADER) })).toMatchObject({ errorCode: "EMPTY_FILE" });
    expect(await upload({ file: file("ref,amount\nA,1") })).toMatchObject({
      errorCode: "BAD_HEADER",
    });
    expect(
      await upload({ file: { ...file(GOOD), size_bytes: 5 * 1024 * 1024 + 1 } })
    ).toMatchObject({ errorCode: "FILE_TOO_LARGE" });
    const many = [
      HEADER,
      ...Array.from({ length: 5001 }, (_, i) => `R-${i},TILL,Cafe,,,,5512345,,100,OTHER,`),
    ].join("\n");
    expect(await upload({ file: file(many) })).toMatchObject({ errorCode: "TOO_MANY_ROWS" });
  });

  it("refuses a merchant that can't pay out", async () => {
    expect(await upload({ merchant_id: PWANI })).toMatchObject({
      resultCode: 422,
      errorCode: "PAYOUTS_DISABLED",
    });
  });

  it("replays a retried upload instead of creating two batches", async () => {
    const key = crypto.randomUUID();
    const first = await upload({}, OPERATOR, key);
    const again = await upload({}, OPERATOR, key);
    expect(again).toEqual(first);
    expect(
      getMockStore().payout_batch.filter((row) => row.client_batch_reference === "MBOGA-NOV-W3")
    ).toHaveLength(1);
  });
});

describe("POST /payouts/batches/:publicId/cancel", () => {
  it("cancels before processing with a reason, cancelling its payouts and releasing their holds", async () => {
    const batch = (await upload({})).data as Batch;
    const path = `/payouts/batches/${batch.public_id}/cancel`;
    const route = "/payouts/batches/:publicId/cancel" as const;
    expect(
      (
        await call(OPERATOR, "POST", path, route, {
          body: { reason: " ", updated_at: batch.updated_at },
        })
      ).errors?.[0]
    ).toMatchObject({ field: "reason" });
    expect(
      await call(OPERATOR, "POST", path, route, {
        body: { reason: "Wrong week", updated_at: "2026-01-01T00:00:00Z" },
      })
    ).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });
    const reply = await call(OPERATOR, "POST", path, route, {
      body: { reason: "Wrong week's file", updated_at: batch.updated_at },
    });
    expect(reply.resultCode).toBe(200);
    const store = getMockStore();
    const row = store.payout_batch.find((candidate) => candidate.public_id === batch.public_id)!;
    expect(row.status).toBe("CANCELLED");
    const payouts = store.payout.filter((payout) => payout.payout_batch_id === row.id);
    expect(payouts.every((payout) => payout.status === "CANCELLED")).toBe(true);
    for (const payout of payouts)
      expect(
        store.ledger_hold.find((hold) => hold.hold_reference === `payout:${payout.id}`)?.status
      ).toBe("RELEASED");
  });

  it("is too late once the batch is processing", async () => {
    const acme = getMockStore().payout_batch.find((row) => row.organisation_id === ACME)!;
    expect((await detail(acme.public_id)).can_cancel).toBe(false);
    const reply = await call(
      OPERATOR,
      "POST",
      `/payouts/batches/${acme.public_id}/cancel`,
      "/payouts/batches/:publicId/cancel",
      {
        body: { reason: "Too late?", updated_at: acme.updated_at },
      }
    );
    expect(reply).toMatchObject({ resultCode: 409, errorCode: "TOO_LATE" });
  });
});
