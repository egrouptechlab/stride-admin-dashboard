import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  nowIso,
  refused,
  writeAudit,
  type FieldProblem,
} from "../core";
import { entryDetail, postEntry, staffName } from "./ledger-adjustments";
import { accountView as fundingAccountView } from "./payout-helpers";
import { type ApiEnvelope } from "@/types/api";
import type { FloatSweepRow, LedgerAccountRow, MockStore } from "@/types/db";

// `/ledger/float` (contract → Float funding and sweeps, FIN-07). One person in Finance records
// money put into the payout float and swept from paybills to it. The entries record transfers made
// at the bank or provider; nothing here moves money. A sweep may land short: the shortfall stays
// in FLOAT_IN_TRANSIT until an adjustment clears it.

const ZERO = BigInt(0);
const AMOUNT = /^[1-9]\d{0,12}$/;

const account = (store: MockStore, id: unknown) =>
  store.ledger_account.find((row) => row.id === id);
const platformAccount = (store: MockStore, type: string, currency: string) =>
  store.ledger_account.find((row) => row.account_type === type && row.currency === currency);

function paybillOf(store: MockStore, clearing: LedgerAccountRow) {
  const paybill = store.collection_account.find((row) => row.id === clearing.owner_id);
  return {
    id: clearing.owner_id ?? 0,
    shortcode: paybill?.shortcode ?? "—",
    name: paybill?.name ?? clearing.name,
  };
}

function sweepView(store: MockStore, row: FloatSweepRow) {
  const float = row.float_account_id === null ? undefined : account(store, row.float_account_id);
  return {
    id: row.id,
    status: row.status,
    currency: row.currency,
    amount: row.amount,
    landed_amount: row.landed_amount,
    shortfall:
      row.landed_amount === null ? null : String(BigInt(row.amount) - BigInt(row.landed_amount)),
    reference: row.reference,
    description: row.description,
    paybill: paybillOf(store, account(store, row.clearing_account_id)!),
    float_account: float ? { id: float.id, name: float.name } : null,
    start_entry_id: row.start_entry_id,
    completion_entry_id: row.completion_entry_id,
    started_by: { id: row.started_by, name: staffName(store, row.started_by) },
    started_at: row.started_at,
    completed_by:
      row.completed_by === null
        ? null
        : { id: row.completed_by, name: staffName(store, row.completed_by) },
    completed_at: row.completed_at,
  };
}

export function position(store: MockStore) {
  const ofType = (type: string) => store.ledger_account.filter((row) => row.account_type === type);
  const open = store.float_sweep
    .filter((row) => row.status === "IN_TRANSIT")
    .sort((a, b) => a.started_at.localeCompare(b.started_at) || a.id - b.id);
  return {
    float_accounts: ofType("PAYOUT_FLOAT").map((row) => {
      const funding = store.payout_account.find((item) => item.id === row.owner_id);
      const view = funding && fundingAccountView(store, funding);
      return {
        ledger_account_id: row.id,
        funding_account: {
          id: row.owner_id ?? 0,
          name: view?.name ?? row.name,
          identifier_masked: view?.identifier_masked ?? "••••",
        },
        currency: row.currency,
        balance: row.balance,
        status: row.status,
      };
    }),
    clearing_accounts: ofType("COLLECTION_CLEARING").map((row) => ({
      ledger_account_id: row.id,
      paybill: paybillOf(store, row),
      currency: row.currency,
      balance: row.balance,
      status: row.status,
    })),
    in_transit: ofType("FLOAT_IN_TRANSIT").map((row) => {
      const mine = open.filter((sweep) => sweep.currency === row.currency);
      const openAmount = mine.reduce((sum, sweep) => sum + BigInt(sweep.amount), ZERO);
      const leftOver = BigInt(row.balance) - openAmount;
      const short = store.float_sweep
        .filter(
          (sweep) =>
            sweep.currency === row.currency &&
            sweep.landed_amount !== null &&
            BigInt(sweep.landed_amount) < BigInt(sweep.amount)
        )
        .map((sweep) => sweep.completed_at!)
        .sort();
      return {
        ledger_account_id: row.id,
        currency: row.currency,
        balance: row.balance,
        open_amount: String(openAmount),
        oldest_open_since: mine[0]?.started_at ?? null,
        left_over: String(leftOver),
        left_over_since: leftOver !== ZERO ? (short[0] ?? null) : null,
      };
    }),
    open_sweeps: open.map((row) => sweepView(store, row)),
  };
}

/** The text and amount rules every write shares; problems on their fields. */
function readCommon(body: Record<string, unknown>, allowed: string[], problems: FieldProblem[]) {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  const amount = typeof body.amount === "string" ? body.amount : "";
  if (!AMOUNT.test(amount))
    problems.push({ field: "amount", message: "Enter a whole amount of at least 1" });
  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (description.length < 3 || description.length > 255)
    problems.push({ field: "description", message: "Describe it in 3 to 255 characters" });
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";
  if (allowed.includes("reference") && (reference.length < 3 || reference.length > 80))
    problems.push({
      field: "reference",
      message: "Give the transfer reference, 3 to 80 characters",
    });
  return { unknown, amount, description, reference };
}

const unknownFields = (fields: string[]) =>
  invalid(
    fields.map((field) => ({ field, message: "Not accepted here" })),
    "UNKNOWN_FIELD"
  );

export function handleLedgerFloat(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, grants, userId } = ctx;
  if (parts[0] !== "ledger" || parts[1] !== "float") return undefined;
  const body = (request.body ?? {}) as Record<string, unknown>;
  const fund = hasPermission(grants, P.floatFund);

  if (parts.length === 2) {
    if (request.method !== "GET") return envelope(404);
    if (!hasPermission(grants, P.ledgerView)) return envelope(403);
    return envelope(200, position(store));
  }

  if (parts.length === 3 && parts[2] === "fundings" && request.method === "POST") {
    if (!fund) return envelope(403);
    return idempotent(store, userId, request.idempotencyKey, body, () => {
      const problems: FieldProblem[] = [];
      const read = readCommon(
        body,
        ["float_account_id", "amount", "reference", "description"],
        problems
      );
      if (read.unknown.length) return unknownFields(read.unknown);
      const float = account(store, body.float_account_id);
      if (float?.account_type !== "PAYOUT_FLOAT")
        problems.push({ field: "float_account_id", message: "Choose a payout float" });
      if (problems.length) return invalid(problems);
      const capital = platformAccount(store, "FLOAT_FUNDING", float!.currency);
      if (!capital)
        return refused(
          422,
          "NO_FLOAT_FUNDING_ACCOUNT",
          `No float funding account in ${float!.currency}`
        );
      const posted = postEntry(store, {
        entry_type: "FLOAT_FUNDING",
        source_system: "OPS",
        source_reference: read.reference,
        idempotency_key: `float_funding:${request.idempotencyKey ?? crypto.randomUUID()}`,
        description: read.description,
        created_by: `staff:${userId}`,
        reverses_entry_id: null,
        lines: [
          { ledger_account_id: float!.id, debit: read.amount, credit: "0" },
          { ledger_account_id: capital.id, debit: "0", credit: read.amount },
        ],
      });
      if ("refusal" in posted) return posted.refusal;
      writeAudit(store, {
        user_account_id: userId,
        action: "FLOAT_FUNDED",
        entity_type: "ledger_entry",
        entity_id: posted.entry.ledger_entry_id,
        new_values: { float_account_id: float!.id, amount: read.amount, reference: read.reference },
      });
      return envelope(201, entryDetail(store, posted.entry, grants));
    });
  }

  if (parts.length === 3 && parts[2] === "sweeps" && request.method === "POST") {
    if (!fund) return envelope(403);
    return idempotent(store, userId, request.idempotencyKey, body, () => {
      const problems: FieldProblem[] = [];
      const read = readCommon(
        body,
        ["clearing_account_id", "amount", "reference", "description"],
        problems
      );
      if (read.unknown.length) return unknownFields(read.unknown);
      const clearing = account(store, body.clearing_account_id);
      if (clearing?.account_type !== "COLLECTION_CLEARING")
        problems.push({
          field: "clearing_account_id",
          message: "Choose a paybill's clearing account",
        });
      if (problems.length) return invalid(problems);
      const transit = platformAccount(store, "FLOAT_IN_TRANSIT", clearing!.currency);
      if (!transit)
        return refused(
          422,
          "NO_FLOAT_IN_TRANSIT",
          `No float in transit account in ${clearing!.currency}`
        );
      const id = Math.max(0, ...store.float_sweep.map((row) => row.id)) + 1;
      const posted = postEntry(store, {
        entry_type: "FLOAT_SWEEP",
        source_system: "OPS",
        source_reference: `float_sweep:${id}`,
        idempotency_key: `float_sweep:${id}:start`,
        description: read.description,
        created_by: `staff:${userId}`,
        reverses_entry_id: null,
        lines: [
          { ledger_account_id: transit.id, debit: read.amount, credit: "0" },
          { ledger_account_id: clearing!.id, debit: "0", credit: read.amount },
        ],
      });
      if ("refusal" in posted) return posted.refusal;
      const row: FloatSweepRow = {
        id,
        status: "IN_TRANSIT",
        currency: clearing!.currency,
        amount: read.amount,
        reference: read.reference,
        description: read.description,
        clearing_account_id: clearing!.id,
        start_entry_id: posted.entry.ledger_entry_id,
        started_by: userId,
        started_at: posted.entry.created_at,
        float_account_id: null,
        landed_amount: null,
        completion_entry_id: null,
        completed_by: null,
        completed_at: null,
      };
      store.float_sweep.push(row);
      writeAudit(store, {
        user_account_id: userId,
        action: "FLOAT_SWEEP_STARTED",
        entity_type: "float_sweep",
        entity_id: id,
        new_values: {
          clearing_account_id: clearing!.id,
          amount: read.amount,
          reference: read.reference,
        },
      });
      return envelope(201, sweepView(store, row));
    });
  }

  if (parts.length === 5 && parts[2] === "sweeps" && parts[4] === "completion") {
    if (request.method !== "POST") return envelope(404);
    if (!fund) return envelope(403);
    return idempotent(store, userId, request.idempotencyKey, body, () => {
      const row = store.float_sweep.find((item) => item.id === Number(parts[3]));
      if (!row) return envelope(404);
      if (row.status === "COMPLETED")
        return refused(409, "SWEEP_COMPLETED", `Sweep ${row.id} has already landed`);
      const problems: FieldProblem[] = [];
      const read = readCommon(body, ["float_account_id", "amount", "description"], problems);
      if (read.unknown.length) return unknownFields(read.unknown);
      if (AMOUNT.test(read.amount) && BigInt(read.amount) > BigInt(row.amount))
        problems.push({
          field: "amount",
          message: "That's more than was sent; enter what arrived",
        });
      const float = account(store, body.float_account_id);
      if (float?.account_type !== "PAYOUT_FLOAT")
        problems.push({ field: "float_account_id", message: "Choose a payout float" });
      else if (float.currency !== row.currency)
        problems.push({ field: "float_account_id", message: `Choose a ${row.currency} float` });
      if (problems.length) return invalid(problems);
      const transit = platformAccount(store, "FLOAT_IN_TRANSIT", row.currency)!;
      const posted = postEntry(store, {
        entry_type: "FLOAT_SWEEP",
        source_system: "OPS",
        source_reference: `float_sweep:${row.id}`,
        idempotency_key: `float_sweep:${row.id}:complete`,
        description: read.description,
        created_by: `staff:${userId}`,
        reverses_entry_id: null,
        lines: [
          { ledger_account_id: float!.id, debit: read.amount, credit: "0" },
          { ledger_account_id: transit.id, debit: "0", credit: read.amount },
        ],
      });
      if ("refusal" in posted) return posted.refusal;
      Object.assign(row, {
        status: "COMPLETED",
        float_account_id: float!.id,
        landed_amount: read.amount,
        completion_entry_id: posted.entry.ledger_entry_id,
        completed_by: userId,
        completed_at: nowIso(),
      });
      writeAudit(store, {
        user_account_id: userId,
        action: "FLOAT_SWEEP_COMPLETED",
        entity_type: "float_sweep",
        entity_id: row.id,
        old_values: { status: "IN_TRANSIT" },
        new_values: {
          status: "COMPLETED",
          float_account_id: float!.id,
          landed_amount: read.amount,
        },
      });
      return envelope(201, sweepView(store, row));
    });
  }

  return envelope(404);
}
