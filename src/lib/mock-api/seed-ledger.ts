import type { LedgerAccountRow, LedgerEntryRow, MockTables } from "@/types/db";

/*
 * The mock ledger (`psp_ledger`, contract → Ledger), derived from the seeded payments and payouts
 * so the books agree with them: every entry balances, every line carries `balance_after`, and every
 * stored balance equals the sum of its lines. Entries post in time order:
 *  - opening balances on migration, for merchants that send payouts, and float funding;
 *  - each posted received payment: to the merchant (net of its fee) or to suspense;
 *  - each payout hold: reserve, then capture (with the provider's charge) or release.
 * Payouts and holds changed later by mock routes don't post here; reconciliation (FIN-04) will
 * show those as breaks.
 */

const DAY = 86_400_000;
const EAT = 3 * 3_600_000;
const OPENING_BALANCE = "3000000";
const FLOAT_FUNDING = "5000000";
const DEBIT_NORMAL = new Set([
  "COLLECTION_CLEARING",
  "PAYOUT_FLOAT",
  "FLOAT_IN_TRANSIT",
  "PROVIDER_FEE_EXPENSE",
]);

export const normalSide = (accountType: string) =>
  DEBIT_NORMAL.has(accountType) ? ("DEBIT" as const) : ("CREDIT" as const);

type Line = { account: LedgerAccountRow; debit?: string; credit?: string };
type EntrySpec = Omit<
  LedgerEntryRow,
  "ledger_entry_id" | "amount" | "effective_date" | "reverses_entry_id"
> & { id?: number; lines: Line[] };

const iso = (time: number) => new Date(time).toISOString();
const eatDate = (at: string) => new Date(Date.parse(at) + EAT).toISOString().slice(0, 10);

export function addLedgerSeed(tables: MockTables): void {
  const currency = "KES";
  const start = iso(Date.now() - 61 * DAY);
  const accounts: LedgerAccountRow[] = [];
  const account = (
    accountType: string,
    ownerType: LedgerAccountRow["owner_type"],
    ownerId: number | null,
    name: string
  ) => {
    const found = accounts.find(
      (row) =>
        row.account_type === accountType && row.owner_type === ownerType && row.owner_id === ownerId
    );
    if (found) return found;
    const row: LedgerAccountRow = {
      id: accounts.length + 1,
      account_type: accountType,
      owner_type: ownerType,
      owner_id: ownerId,
      currency,
      name: `${name} (${currency})`,
      balance: "0",
      allow_negative: false,
      version: 0,
      status: "ACTIVE",
      created_at: start,
      updated_at: start,
    };
    accounts.push(row);
    return row;
  };

  const platform = (accountType: string, name: string) =>
    account(accountType, "PLATFORM", null, name);
  const feeRevenue = platform("FEE_REVENUE", "Fee revenue");
  const floatFunding = platform("FLOAT_FUNDING", "Float funding");
  platform("FLOAT_IN_TRANSIT", "Float in transit");
  const providerFeeExpense = platform("PROVIDER_FEE_EXPENSE", "Provider fee expense");
  platform("REFUND_PAYABLE", "Refund payable");
  const clearing = (paybillId: number) => {
    const paybill = tables.collection_account.find((row) => row.id === paybillId);
    return account(
      "COLLECTION_CLEARING",
      "COLLECTION_ACCOUNT",
      paybillId,
      `Paybill ${paybill?.shortcode ?? paybillId} clearing`
    );
  };
  const suspense = (paybillId: number) => {
    const paybill = tables.collection_account.find((row) => row.id === paybillId);
    return account(
      "SUSPENSE",
      "COLLECTION_ACCOUNT",
      paybillId,
      `Paybill ${paybill?.shortcode ?? paybillId} suspense`
    );
  };
  for (const paybill of tables.collection_account) {
    clearing(paybill.id);
    suspense(paybill.id);
  }
  const float = (payoutAccountId: number) => {
    const row = tables.payout_account.find((item) => item.id === payoutAccountId);
    return account(
      "PAYOUT_FLOAT",
      "PAYOUT_ACCOUNT",
      payoutAccountId,
      `${row?.name ?? `Funding account ${payoutAccountId}`} float`
    );
  };
  const merchantName = (id: number) =>
    tables.organisation.find((org) => org.id === id)?.trading_name ?? `Merchant ${id}`;
  const available = (merchantId: number) =>
    account("MERCHANT_AVAILABLE", "MERCHANT", merchantId, `${merchantName(merchantId)} available`);
  const reserved = (merchantId: number) =>
    account("MERCHANT_RESERVED", "MERCHANT", merchantId, `${merchantName(merchantId)} reserved`);

  const specs: EntrySpec[] = [];
  const controller = tables.user_account.find((row) => row.username === "grace.akinyi");

  // Opening balances on migration, and the float the payout accounts were funded with.
  const firstPaybill = tables.collection_account[0];
  const payoutMerchants = [...new Set(tables.ledger_hold.map((hold) => hold.organisation_id))];
  for (const merchantId of payoutMerchants.sort((a, b) => a - b))
    specs.push({
      entry_type: "ADJUSTMENT",
      source_system: "OPS",
      source_reference: `migration:merchant:${merchantId}`,
      idempotency_key: `migration:opening:${merchantId}`,
      description: "Opening balance carried over on migration",
      currency,
      created_by: "ledger-migration",
      created_at: iso(Date.now() - 60 * DAY),
      lines: [
        { account: clearing(firstPaybill.id), debit: OPENING_BALANCE },
        { account: available(merchantId), credit: OPENING_BALANCE },
      ],
    });
  for (const row of tables.payout_account)
    specs.push({
      entry_type: "FLOAT_FUNDING",
      source_system: "OPS",
      source_reference: `payout_account:${row.id}`,
      idempotency_key: `float-funding:${row.id}`,
      description: `Float funded for ${row.name}`,
      currency,
      created_by: controller ? `staff:${controller.id}` : "ops",
      created_at: iso(Date.now() - 60 * DAY - 3_600_000),
      lines: [
        { account: float(row.id), debit: FLOAT_FUNDING },
        { account: floatFunding, credit: FLOAT_FUNDING },
      ],
    });

  // Posted received payments: the merchant gets the amount net of its fee, or it waits in suspense.
  for (const payment of tables.received_payment) {
    if (payment.ledger_entry_id === null) continue;
    const at = payment.ledger_posted_at ?? payment.received_at;
    const reference = `received_payment:${payment.id}`;
    const base = {
      id: payment.ledger_entry_id,
      source_system: "COLLECTION" as const,
      source_reference: reference,
      idempotency_key: `collection:${reference}`,
      currency: payment.currency,
      created_by: "collection-service",
      created_at: at,
    };
    if (payment.organisation_id === null) {
      specs.push({
        ...base,
        entry_type: "SUSPENSE_IN",
        description: `Received payment ${payment.provider_transaction_id} into suspense`,
        lines: [
          { account: clearing(payment.collection_account_id), debit: payment.amount },
          { account: suspense(payment.collection_account_id), credit: payment.amount },
        ],
      });
      continue;
    }
    const fee = BigInt(payment.fee_amount);
    const net = BigInt(payment.amount) - fee;
    specs.push({
      ...base,
      entry_type: "PAYMENT_RECEIVED",
      description: `Received payment ${payment.provider_transaction_id}`,
      lines: [
        { account: clearing(payment.collection_account_id), debit: payment.amount },
        { account: available(payment.organisation_id), credit: String(net) },
        ...(fee > BigInt(0) ? [{ account: feeRevenue, credit: String(fee) }] : []),
      ],
    });
  }

  // Payout holds: reserve the amount and fee, then capture it to the float or release it back.
  for (const hold of tables.ledger_hold) {
    const payoutId = Number(hold.hold_reference.split(":")[1]);
    const payout = tables.payout.find((row) => row.id === payoutId);
    if (!payout) continue;
    const base = {
      source_system: "PAYOUT" as const,
      source_reference: hold.hold_reference,
      currency: hold.currency,
      created_by: "payout-service",
    };
    specs.push({
      ...base,
      entry_type: "PAYOUT_RESERVE",
      idempotency_key: `payout:reserve:${payoutId}`,
      description: `Funds reserved for payout ${payout.client_reference}`,
      created_at: hold.created_at,
      lines: [
        { account: available(hold.organisation_id), debit: hold.amount },
        { account: reserved(hold.organisation_id), credit: hold.amount },
      ],
    });
    if (hold.status === "ACTIVE" || !hold.closed_at) continue;
    if (hold.status === "CAPTURED") {
      const route = tables.payout_route.find((row) => row.id === payout.payout_route_id);
      specs.push({
        ...base,
        entry_type: "PAYOUT_CAPTURE",
        idempotency_key: `payout:capture:${payoutId}`,
        description: `Payout ${payout.client_reference} paid`,
        created_at: hold.closed_at,
        lines: [
          { account: reserved(hold.organisation_id), debit: hold.amount },
          { account: float(route?.payout_account_id ?? 1), credit: payout.amount },
          ...(BigInt(payout.fee_amount) > BigInt(0)
            ? [{ account: feeRevenue, credit: payout.fee_amount }]
            : []),
        ],
      });
      // What the provider charged us, posted with the capture as `capture_hold` does.
      const charge = tables.payout_attempt.find(
        (attempt) => attempt.payout_id === payoutId && attempt.status === "SUCCESS"
      )?.provider_fee;
      if (charge && BigInt(charge) > BigInt(0))
        specs.push({
          ...base,
          entry_type: "PAYOUT_PROVIDER_FEE",
          idempotency_key: `payout:provider_fee:${payoutId}`,
          description: `Provider charge on payout ${payout.client_reference}`,
          created_at: hold.closed_at,
          lines: [
            { account: providerFeeExpense, debit: charge },
            { account: float(route?.payout_account_id ?? 1), credit: charge },
          ],
        });
    } else
      specs.push({
        ...base,
        entry_type: "PAYOUT_RELEASE",
        idempotency_key: `payout:release:${payoutId}`,
        description: `Funds released for payout ${payout.client_reference}`,
        created_at: hold.closed_at,
        lines: [
          { account: reserved(hold.organisation_id), debit: hold.amount },
          { account: available(hold.organisation_id), credit: hold.amount },
        ],
      });
  }

  // Post in time order, so every line's balance_after reads like a statement.
  const entries: MockTables["ledger_entry"] = [];
  const lines: MockTables["ledger_entry_line"] = [];
  let nextId = 80001;
  const taken = new Set(specs.flatMap((spec) => (spec.id ? [spec.id] : [])));
  specs.sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const spec of specs) {
    let id = spec.id;
    if (!id) {
      while (taken.has(nextId)) nextId += 1;
      id = nextId++;
    }
    const total = spec.lines.reduce((sum, line) => sum + BigInt(line.debit ?? "0"), BigInt(0));
    entries.push({
      ledger_entry_id: id,
      entry_type: spec.entry_type,
      source_system: spec.source_system,
      source_reference: spec.source_reference,
      idempotency_key: spec.idempotency_key,
      description: spec.description,
      amount: String(total),
      currency: spec.currency,
      effective_date: eatDate(spec.created_at),
      created_by: spec.created_by,
      reverses_entry_id: null,
      created_at: spec.created_at,
    });
    for (const line of spec.lines) {
      const debit = BigInt(line.debit ?? "0");
      const credit = BigInt(line.credit ?? "0");
      const moved =
        normalSide(line.account.account_type) === "DEBIT" ? debit - credit : credit - debit;
      line.account.balance = String(BigInt(line.account.balance) + moved);
      line.account.version += 1;
      line.account.updated_at = spec.created_at;
      lines.push({
        id: lines.length + 1,
        ledger_entry_id: id,
        ledger_account_id: line.account.id,
        debit: String(debit),
        credit: String(credit),
        balance_after: line.account.balance,
      });
    }
  }

  // Every merchant with an available account has its reserved account too (FIN-01 shows both).
  for (const row of [...accounts])
    if (row.account_type === "MERCHANT_AVAILABLE" && row.owner_id !== null) reserved(row.owner_id);

  tables.ledger_account = accounts;
  tables.ledger_entry = entries;
  tables.ledger_entry_line = lines;

  // FIN-06: one adjustment waiting for a second person in Finance, and one they rejected.
  const staffId = (username: string) =>
    tables.user_account.find((row) => row.username === username)!.id;
  const merchant = accounts.find(
    (row) => row.account_type === "MERCHANT_AVAILABLE" && BigInt(row.balance) > BigInt(0)
  );
  const payment = entries.find((entry) => entry.entry_type === "PAYMENT_RECEIVED");
  if (merchant && payment) {
    const waiting = iso(Date.now() - 2 * 3_600_000);
    const rejected = iso(Date.now() - 2 * DAY);
    tables.ledger_adjustment = [
      {
        id: 1,
        status: "REJECTED",
        currency,
        description: "Refund a fee the merchant disputed",
        source_reference: payment.source_reference,
        lines: [
          { ledger_account_id: feeRevenue.id, debit: "1500", credit: "0" },
          { ledger_account_id: merchant.id, debit: "0", credit: "1500" },
        ],
        requested_by: staffId("joseph.mwangi"),
        decided_by: staffId("grace.akinyi"),
        decided_at: iso(Date.parse(rejected) + 3_600_000),
        decision_reason: "The fee was right; the plan charges KES 1,500 on this tier",
        ledger_entry_id: null,
        created_at: rejected,
        updated_at: iso(Date.parse(rejected) + 3_600_000),
      },
      {
        id: 2,
        status: "PENDING_APPROVAL",
        currency,
        description: "Fee charged twice on one payment",
        source_reference: payment.source_reference,
        lines: [
          { ledger_account_id: feeRevenue.id, debit: "150", credit: "0" },
          { ledger_account_id: merchant.id, debit: "0", credit: "150" },
        ],
        requested_by: staffId("lucy.chebet"),
        decided_by: null,
        decided_at: null,
        decision_reason: null,
        ledger_entry_id: null,
        created_at: waiting,
        updated_at: waiting,
      },
    ];
  }
}
