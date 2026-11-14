import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRequest } from "../api/transport";

// FIN-07 (contract → Float funding and sweeps): one person in Finance records money put into the
// float and swept from paybills to it. A sweep may land short; the shortfall stays in transit.

const FINANCE = "peter.omondi";
const CEO = "samuel.kariuki";
const ADMIN = "john.doe";

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;

type Reply<T = unknown> = {
  resultCode: number;
  success: boolean;
  message: string;
  errorCode?: string;
  errors?: { field: string; message: string }[];
  data: T;
};
type Sweep = {
  id: number;
  status: string;
  amount: string;
  landed_amount: string | null;
  shortfall: string | null;
  paybill: { id: number; shortcode: string };
  float_account: { id: number } | null;
  start_entry_id: number;
  completion_entry_id: number | null;
  started_by: { id: number };
};
type Position = {
  float_accounts: {
    ledger_account_id: number;
    funding_account: { id: number; name: string; identifier_masked: string };
    balance: string;
  }[];
  clearing_accounts: {
    ledger_account_id: number;
    paybill: { shortcode: string };
    balance: string;
  }[];
  in_transit: {
    currency: string;
    balance: string;
    open_amount: string;
    oldest_open_since: string | null;
    left_over: string;
    left_over_since: string | null;
  }[];
  open_sweeps: Sweep[];
};
type Entry = {
  id: number;
  entry_type: string;
  source_reference: string;
  created_by: { kind: string; id?: number };
  lines: { account: { id: number; account_type: string }; debit: string; credit: string }[];
};

function call<T = unknown>(
  as: string,
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  extra: { body?: unknown; key?: string } = {}
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    correlationId: "float-test",
    token: issueMockToken(idOf(as)),
    body: extra.body,
    idempotencyKey: method === "GET" ? undefined : (extra.key ?? crypto.randomUUID()),
  }) as Promise<Reply<T>>;
}
const position = async (as = FINANCE) =>
  (await call<Position>(as, "GET", "/ledger/float", "/ledger/float")).data;
const fund = (body: Record<string, unknown>, as = FINANCE, key?: string) =>
  call<Entry>(as, "POST", "/ledger/float/fundings", "/ledger/float/fundings", { body, key });
const startSweep = (body: Record<string, unknown>, as = FINANCE) =>
  call<Sweep>(as, "POST", "/ledger/float/sweeps", "/ledger/float/sweeps", { body });
const complete = (id: number, body: Record<string, unknown>, as = FINANCE) =>
  call<Sweep>(
    as,
    "POST",
    `/ledger/float/sweeps/${id}/completion`,
    "/ledger/float/sweeps/:id/completion",
    { body }
  );

const accountOf = (type: string) =>
  getMockStore().ledger_account.find(
    (row) =>
      row.account_type === type &&
      (type !== "COLLECTION_CLEARING" || BigInt(row.balance) > BigInt(1000))
  )!;
const balanceOf = (id: number) =>
  getMockStore().ledger_account.find((row) => row.id === id)!.balance;
const fieldsOf = (reply: Reply) => (reply.errors ?? []).map((error) => error.field).sort();
const healthy = async () =>
  (await call<{ healthy: boolean }>(FINANCE, "GET", "/ledger/controls", "/ledger/controls")).data
    .healthy;

beforeEach(() => resetMockStore());

describe("the float position", () => {
  it("is read with psp.ledger.view", async () => {
    expect((await call(CEO, "GET", "/ledger/float", "/ledger/float")).resultCode).toBe(200);
    expect((await call(ADMIN, "GET", "/ledger/float", "/ledger/float")).resultCode).toBe(403);
  });

  it("lists each float with its funding account masked, each paybill's clearing, and nothing in transit", async () => {
    const data = await position();
    const floats = getMockStore().ledger_account.filter(
      (row) => row.account_type === "PAYOUT_FLOAT"
    );
    expect(data.float_accounts.map((row) => row.ledger_account_id).sort()).toEqual(
      floats.map((row) => row.id).sort()
    );
    for (const row of data.float_accounts) {
      expect(row.funding_account.identifier_masked).toMatch(/^•+\d{4}$/);
      expect(row).not.toHaveProperty("funding_account.identifier");
    }
    expect(data.clearing_accounts.length).toBeGreaterThan(0);
    expect(data.in_transit).toEqual([
      {
        ledger_account_id: accountOf("FLOAT_IN_TRANSIT").id,
        currency: "KES",
        balance: "0",
        open_amount: "0",
        oldest_open_since: null,
        left_over: "0",
        left_over_since: null,
      },
    ]);
    expect(data.open_sweeps).toEqual([]);
  });
});

describe("funding the float", () => {
  const valid = () => ({
    float_account_id: accountOf("PAYOUT_FLOAT").id,
    amount: "500000",
    reference: "FT2631800017",
    description: "Top-up from the operating account",
  });

  it("needs psp.float.fund", async () => {
    expect((await fund(valid(), CEO)).resultCode).toBe(403);
  });

  it("refuses a fractional amount, short text and an account that isn't a float, on their fields", async () => {
    const reply = await fund({
      float_account_id: accountOf("COLLECTION_CLEARING").id,
      amount: "12.50",
      reference: "x",
      description: "",
    });
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "VALIDATION" });
    expect(fieldsOf(reply)).toEqual(["amount", "description", "float_account_id", "reference"]);
  });

  it("posts FLOAT_FUNDING: debit the float, credit float funding, by the person who recorded it", async () => {
    const float = accountOf("PAYOUT_FLOAT");
    const funding = accountOf("FLOAT_FUNDING");
    const [floatBefore, fundingBefore] = [float.balance, funding.balance];
    const reply = await fund(valid());
    expect(reply.resultCode).toBe(201);
    expect(reply.data).toMatchObject({
      entry_type: "FLOAT_FUNDING",
      source_reference: "FT2631800017",
      created_by: { kind: "STAFF", id: idOf(FINANCE) },
    });
    expect(
      reply.data.lines.map((line) => [line.account.account_type, line.debit, line.credit])
    ).toEqual([
      ["PAYOUT_FLOAT", "500000", "0"],
      ["FLOAT_FUNDING", "0", "500000"],
    ]);
    expect(balanceOf(float.id)).toBe(String(BigInt(floatBefore) + BigInt(500000)));
    expect(balanceOf(funding.id)).toBe(String(BigInt(fundingBefore) + BigInt(500000)));
    expect(await healthy()).toBe(true);
    expect(getMockStore().audit_log.at(-1)!.action).toBe("FLOAT_FUNDED");
  });

  it("posts once for a retried submission", async () => {
    const key = crypto.randomUUID();
    const first = await fund(valid(), FINANCE, key);
    const again = await fund(valid(), FINANCE, key);
    expect(again.data.id).toBe(first.data.id);
    expect(
      getMockStore().ledger_entry.filter((row) => row.source_reference === "FT2631800017")
    ).toHaveLength(1);
  });

  it("refuses a frozen float with the ledger's code", async () => {
    getMockStore().ledger_account.find((row) => row.id === valid().float_account_id)!.status =
      "FROZEN";
    expect((await fund(valid())).errorCode).toBe("ACCOUNT_NOT_ACTIVE");
  });
});

describe("sweeping a paybill into the float", () => {
  const sweepFrom = (amount = "200000") => ({
    clearing_account_id: accountOf("COLLECTION_CLEARING").id,
    amount,
    reference: "FT2631700042",
    description: "Weekly sweep to the B2C float",
  });

  it("starts: clearing goes down, in transit goes up, and the sweep shows as open with its age", async () => {
    const clearing = accountOf("COLLECTION_CLEARING");
    const clearingBefore = clearing.balance;
    const reply = await startSweep(sweepFrom());
    expect(reply.resultCode).toBe(201);
    expect(reply.data).toMatchObject({
      status: "IN_TRANSIT",
      amount: "200000",
      landed_amount: null,
      float_account: null,
      completion_entry_id: null,
      started_by: { id: idOf(FINANCE) },
    });
    const start = getMockStore().ledger_entry.find(
      (row) => row.ledger_entry_id === reply.data.start_entry_id
    )!;
    expect(start).toMatchObject({
      entry_type: "FLOAT_SWEEP",
      source_reference: `float_sweep:${reply.data.id}`,
      idempotency_key: `float_sweep:${reply.data.id}:start`,
    });
    expect(balanceOf(clearing.id)).toBe(String(BigInt(clearingBefore) - BigInt(200000)));
    const data = await position();
    expect(data.in_transit[0]).toMatchObject({
      balance: "200000",
      open_amount: "200000",
      left_over: "0",
    });
    expect(data.in_transit[0].oldest_open_since).toBeTruthy();
    expect(data.open_sweeps.map((sweep) => sweep.id)).toEqual([reply.data.id]);
    expect(getMockStore().audit_log.at(-1)!.action).toBe("FLOAT_SWEEP_STARTED");
  });

  it("refuses to sweep more than the paybill holds, and an account that isn't a clearing account", async () => {
    const clearing = accountOf("COLLECTION_CLEARING");
    const tooMuch = await startSweep(sweepFrom(String(BigInt(clearing.balance) + BigInt(1))));
    expect(tooMuch).toMatchObject({ resultCode: 422, errorCode: "ck_la_no_overdraft" });
    const wrong = await startSweep({
      ...sweepFrom(),
      clearing_account_id: accountOf("PAYOUT_FLOAT").id,
    });
    expect(fieldsOf(wrong)).toEqual(["clearing_account_id"]);
  });

  it("completes in full: the float gets it all and nothing is left in transit", async () => {
    const sweep = (await startSweep(sweepFrom())).data;
    const float = accountOf("PAYOUT_FLOAT");
    const floatBefore = float.balance;
    const reply = await complete(sweep.id, {
      float_account_id: float.id,
      amount: "200000",
      description: "Landed in the B2C float",
    });
    expect(reply.resultCode).toBe(201);
    expect(reply.data).toMatchObject({
      status: "COMPLETED",
      landed_amount: "200000",
      shortfall: "0",
      float_account: { id: float.id },
    });
    const done = getMockStore().ledger_entry.find(
      (row) => row.ledger_entry_id === reply.data.completion_entry_id
    )!;
    expect(done.idempotency_key).toBe(`float_sweep:${sweep.id}:complete`);
    expect(balanceOf(float.id)).toBe(String(BigInt(floatBefore) + BigInt(200000)));
    expect((await position()).in_transit[0]).toMatchObject({ balance: "0", left_over: "0" });
    expect((await position()).open_sweeps).toEqual([]);
    expect(await healthy()).toBe(true);
    expect(getMockStore().audit_log.at(-1)!.action).toBe("FLOAT_SWEEP_COMPLETED");
  });

  it("completes short: the shortfall stays in transit, shown with its age", async () => {
    const sweep = (await startSweep(sweepFrom())).data;
    const reply = await complete(sweep.id, {
      float_account_id: accountOf("PAYOUT_FLOAT").id,
      amount: "199850",
      description: "Bank kept KES 150",
    });
    expect(reply.data).toMatchObject({
      status: "COMPLETED",
      landed_amount: "199850",
      shortfall: "150",
    });
    const transit = (await position()).in_transit[0];
    expect(transit).toMatchObject({ balance: "150", open_amount: "0", left_over: "150" });
    expect(transit.left_over_since).toBeTruthy();
  });

  it("completes once, with at most what was sent, into a float in its currency", async () => {
    const sweep = (await startSweep(sweepFrom())).data;
    const float = accountOf("PAYOUT_FLOAT");
    const body = { float_account_id: float.id, amount: "200000", description: "Landed" };
    expect(fieldsOf(await complete(sweep.id, { ...body, amount: "200001" }))).toEqual(["amount"]);
    getMockStore().ledger_account.find((row) => row.id === float.id)!.currency = "UGX";
    expect(fieldsOf(await complete(sweep.id, body))).toEqual(["float_account_id"]);
    getMockStore().ledger_account.find((row) => row.id === float.id)!.currency = "KES";
    expect((await complete(sweep.id, body)).resultCode).toBe(201);
    expect(await complete(sweep.id, body)).toMatchObject({
      resultCode: 409,
      errorCode: "SWEEP_COMPLETED",
    });
    expect((await complete(9999, body)).resultCode).toBe(404);
  });

  it("needs psp.float.fund to start or complete", async () => {
    expect((await startSweep(sweepFrom(), CEO)).resultCode).toBe(403);
    const sweep = (await startSweep(sweepFrom())).data;
    const reply = await complete(
      sweep.id,
      { float_account_id: accountOf("PAYOUT_FLOAT").id, amount: "1", description: "Landed" },
      CEO
    );
    expect(reply.resultCode).toBe(403);
  });
});
