import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  isCurrentVersion,
  nowIso,
  pageOf,
  pageParams,
  refused,
  writeAudit,
  type FieldProblem,
} from "../core";
import { normalSide } from "../seed-ledger";
import { sourceOf } from "./ledger";
import { type ApiEnvelope } from "@/types/api";
import type { LedgerAdjustmentRow, LedgerEntryRow, MockStore } from "@/types/db";
<<<<<<< HEAD
import { userName } from "./accounts";
=======
>>>>>>> feature/04-finance-adjustments

// FIN-06 (contract → Adjustments and reversals) and FIN-02's entry detail. Adjustments are
// maker-checker: preparing saves a request, and only another person's approval posts the entry.
// Reversals post at once, once, and never for an entry tied to a payout hold. Posting follows
// `_post_lines` in `docs/sql/ledger_schema.sql`: one currency, active accounts, balanced, and no
// balance below zero unless the account allows it.

type Grants = MockContext["grants"];
type Line = { ledger_account_id: number; debit: string; credit: string };

const ZERO = BigInt(0);
const EAT = 3 * 3_600_000;
const HOLD_ENTRY_TYPES = new Set(["PAYOUT_RESERVE", "PAYOUT_CAPTURE", "PAYOUT_RELEASE"]);
const STATUSES = ["PENDING_APPROVAL", "POSTED", "REJECTED"] as const;
const AMOUNT = /^[1-9]\d{0,12}$/;

const formatKes = (currency: string, amount: bigint) =>
  `${currency} ${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

<<<<<<< HEAD
export const staffName = (store: MockStore, userId: number) => userName(store, userId, "Staff");
=======
function staffName(store: MockStore, userId: number) {
  const user = store.user_account.find((row) => row.id === userId);
  const person = user && store.person.find((row) => row.id === user.person_id);
  return person ? `${person.first_name} ${person.last_name}` : `Staff ${userId}`;
}
>>>>>>> feature/04-finance-adjustments
const staffRef = (store: MockStore, userId: number | null) =>
  userId === null ? null : { id: userId, name: staffName(store, userId) };

/** `staff:<id>` as the staff member, anything else as the service that posted it. */
function creatorOf(store: MockStore, createdBy: string) {
  const [kind, id] = createdBy.split(":");
  return kind === "staff"
    ? { kind: "STAFF" as const, id: Number(id), name: staffName(store, Number(id)) }
    : { kind: "SERVICE" as const, name: createdBy };
}

/**
 * Posts a balanced entry as the ledger's `_post_lines` does, or returns the ledger's refusal. The
 * same idempotency key returns the entry already posted.
 */
<<<<<<< HEAD
export function postEntry(
=======
function postEntry(
>>>>>>> feature/04-finance-adjustments
  store: MockStore,
  spec: Omit<
    LedgerEntryRow,
    "ledger_entry_id" | "amount" | "currency" | "effective_date" | "created_at"
  > & {
    lines: Line[];
  }
): { entry: LedgerEntryRow } | { refusal: ApiEnvelope<unknown> } {
  const existing = store.ledger_entry.find((row) => row.idempotency_key === spec.idempotency_key);
  if (existing) return { entry: existing };
  const accounts = spec.lines.map((line) =>
    store.ledger_account.find((row) => row.id === line.ledger_account_id)!
  );
  const inactive = accounts.find((account) => account.status !== "ACTIVE");
  if (inactive)
    return {
      refusal: refused(422, "ACCOUNT_NOT_ACTIVE", `${inactive.name} is frozen or closed`),
    };
  const next = new Map<number, bigint>();
  spec.lines.forEach((line, index) => {
    const account = accounts[index];
    const debit = BigInt(line.debit);
    const credit = BigInt(line.credit);
    const moved = normalSide(account.account_type) === "DEBIT" ? debit - credit : credit - debit;
    next.set(account.id, (next.get(account.id) ?? BigInt(account.balance)) + moved);
  });
  const overdrawn = accounts.find(
    (account) => !account.allow_negative && next.get(account.id)! < ZERO
  );
  if (overdrawn)
    return {
      refusal: refused(422, "ck_la_no_overdraft", `Would take ${overdrawn.name} below zero`),
    };

  const now = nowIso();
  const entry: LedgerEntryRow = {
    ledger_entry_id: Math.max(0, ...store.ledger_entry.map((row) => row.ledger_entry_id)) + 1,
    entry_type: spec.entry_type,
    source_system: spec.source_system,
    source_reference: spec.source_reference,
    idempotency_key: spec.idempotency_key,
    description: spec.description,
    amount: String(spec.lines.reduce((sum, line) => sum + BigInt(line.debit), ZERO)),
    currency: accounts[0].currency,
    effective_date: new Date(Date.now() + EAT).toISOString().slice(0, 10),
    created_by: spec.created_by,
    reverses_entry_id: spec.reverses_entry_id,
    created_at: now,
  };
  store.ledger_entry.push(entry);
  for (const account of new Set(accounts)) {
    account.balance = String(next.get(account.id));
    account.version += 1;
    account.updated_at = now;
  }
  let lineId = Math.max(0, ...store.ledger_entry_line.map((row) => row.id));
  spec.lines.forEach((line, index) =>
    store.ledger_entry_line.push({
      id: ++lineId,
      ledger_entry_id: entry.ledger_entry_id,
      ledger_account_id: line.ledger_account_id,
      debit: line.debit,
      credit: line.credit,
      balance_after: accounts[index].balance,
    })
  );
  return { entry };
}

const linesOfEntry = (store: MockStore, entryId: number) =>
  store.ledger_entry_line.filter((line) => line.ledger_entry_id === entryId);
const reversalOf = (store: MockStore, entryId: number) =>
  store.ledger_entry.find((row) => row.reverses_entry_id === entryId);

/** Whether the caller may reverse the entry, and if not, why (contract → entry detail). */
function reverseCheck(store: MockStore, entry: LedgerEntryRow, grants: Grants) {
  const reversal = reversalOf(store, entry.ledger_entry_id);
  if (reversal) return `Reversed by LE-${reversal.ledger_entry_id}`;
  if (HOLD_ENTRY_TYPES.has(entry.entry_type))
    return "Tied to a payout hold: correct it through the payout";
  if (!hasPermission(grants, P.ledgerAdjust)) return "Only Finance reverses entries";
  return null;
}

/** FIN-02 entry detail, with whether it can be reversed and the adjustment it came from. */
<<<<<<< HEAD
export function entryDetail(store: MockStore, entry: LedgerEntryRow, grants: Grants) {
=======
function entryDetail(store: MockStore, entry: LedgerEntryRow, grants: Grants) {
>>>>>>> feature/04-finance-adjustments
  const cannot = reverseCheck(store, entry, grants);
  const adjustment = store.ledger_adjustment.find(
    (row) => row.ledger_entry_id === entry.ledger_entry_id
  );
  return {
    id: entry.ledger_entry_id,
    entry_type: entry.entry_type,
    source_system: entry.source_system,
    source_reference: entry.source_reference,
    source: sourceOf(store, entry.source_reference),
    idempotency_key: entry.idempotency_key,
    currency: entry.currency,
    total_amount: entry.amount,
    description: entry.description,
    effective_date: entry.effective_date,
    created_by: creatorOf(store, entry.created_by),
    created_at: entry.created_at,
    reverses_entry_id: entry.reverses_entry_id,
    reversed_by_entry_id: reversalOf(store, entry.ledger_entry_id)?.ledger_entry_id ?? null,
    can_reverse: cannot === null,
    cannot_reverse_reason: cannot,
    adjustment: adjustment
      ? {
          id: adjustment.id,
          requested_by: staffName(store, adjustment.requested_by),
          decided_by: staffName(store, adjustment.decided_by!),
        }
      : null,
    lines: linesOfEntry(store, entry.ledger_entry_id).map((line) => {
      const account = store.ledger_account.find((row) => row.id === line.ledger_account_id)!;
      return {
        line_id: line.id,
        account: { id: account.id, name: account.name, account_type: account.account_type },
        debit: line.debit,
        credit: line.credit,
        balance_after: line.balance_after,
      };
    }),
  };
}

const entryRow = (store: MockStore, entry: LedgerEntryRow) => ({
  id: entry.ledger_entry_id,
  entry_type: entry.entry_type,
  currency: entry.currency,
  total_amount: entry.amount,
  description: entry.description,
  source_reference: entry.source_reference,
  reverses_entry_id: entry.reverses_entry_id,
  created_by: creatorOf(store, entry.created_by),
  created_at: entry.created_at,
});

function cannotDecide(row: LedgerAdjustmentRow, userId: number, grants: Grants) {
  if (row.status === "POSTED") return "Already approved and posted";
  if (row.status === "REJECTED") return "Already rejected";
  if (!hasPermission(grants, P.ledgerAdjust)) return "Only Finance approves adjustments";
  if (row.requested_by === userId) return "You prepared this adjustment";
  return null;
}

/** The adjustment's fields both the list row and the detail carry. */
function adjustmentFields(store: MockStore, row: LedgerAdjustmentRow) {
  return {
    id: row.id,
    status: row.status,
    currency: row.currency,
    total_amount: String(row.lines.reduce((sum, line) => sum + BigInt(line.debit), ZERO)),
    description: row.description,
    source_reference: row.source_reference,
    requested_by: staffRef(store, row.requested_by)!,
    created_at: row.created_at,
    decided_by: staffRef(store, row.decided_by),
    decided_at: row.decided_at,
    decision_reason: row.decision_reason,
    ledger_entry_id: row.ledger_entry_id,
    updated_at: row.updated_at,
  };
}

const adjustmentRow = (store: MockStore, row: LedgerAdjustmentRow) => ({
  ...adjustmentFields(store, row),
  line_count: row.lines.length,
});

function adjustmentView(
  store: MockStore,
  row: LedgerAdjustmentRow,
  userId: number,
  grants: Grants
) {
  const cannot = cannotDecide(row, userId, grants);
  return {
    ...adjustmentFields(store, row),
    lines: row.lines.map((line) => {
      const account = store.ledger_account.find((item) => item.id === line.ledger_account_id)!;
      return {
        account: {
          id: account.id,
          name: account.name,
          account_type: account.account_type,
          balance: account.balance,
          status: account.status,
        },
        debit: line.debit,
        credit: line.credit,
      };
    }),
    can_decide: cannot === null,
    cannot_decide_reason: cannot,
  };
}

/** The contract's rules for preparing an adjustment: the lines to save, or the field problems. */
function readAdjustment(
  store: MockStore,
  body: Record<string, unknown>
):
  | { lines: Line[]; currency: string; description: string; reference: string }
  | ApiEnvelope<unknown> {
  const allowed = new Set(["currency", "description", "source_reference", "lines"]);
  const unknown = Object.keys(body).filter((key) => !allowed.has(key));
  if (unknown.length)
    return invalid(
      unknown.map((field) => ({ field, message: "Not accepted here" })),
      "UNKNOWN_FIELD"
    );
  const problems: FieldProblem[] = [];
  const currency = typeof body.currency === "string" ? body.currency : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const reference = typeof body.source_reference === "string" ? body.source_reference.trim() : "";
  if (!/^[A-Z]{3}$/.test(currency))
    problems.push({ field: "currency", message: "Choose a currency" });
  if (description.length < 3 || description.length > 255)
    problems.push({
      field: "description",
      message: "Describe the correction in 3 to 255 characters",
    });
  if (reference.length < 3 || reference.length > 80)
    problems.push({
      field: "source_reference",
      message: "Give the reference it corrects, 3 to 80 characters",
    });

  const sent = Array.isArray(body.lines) ? (body.lines as Record<string, unknown>[]) : [];
  if (sent.length < 2 || sent.length > 20)
    problems.push({ field: "lines", message: "An entry has 2 to 20 lines" });
  const lines: Line[] = [];
  const seen = new Set<number>();
  let lineProblems = false;
  sent.forEach((line, index) => {
    const at = `lines.${index}`;
    const fail = (field: string, message: string) => {
      problems.push({ field: `${at}.${field}`, message });
      lineProblems = true;
    };
    const account = store.ledger_account.find((row) => row.id === line?.account_id);
    if (!account) fail("account_id", "No such ledger account");
    else if (account.currency !== currency) fail("account_id", `Not a ${currency} account`);
    else if (account.status !== "ACTIVE") fail("account_id", `${account.name} is frozen or closed`);
    else if (seen.has(account.id)) fail("account_id", "This account is already on another line");
    if (account) seen.add(account.id);
    const hasDebit = line?.debit !== undefined;
    const hasCredit = line?.credit !== undefined;
    if (hasDebit === hasCredit) fail("debit", "A line is a debit or a credit, not both");
    else if (hasDebit && !(typeof line.debit === "string" && AMOUNT.test(line.debit)))
      fail("debit", "Enter a whole amount of at least 1");
    else if (hasCredit && !(typeof line.credit === "string" && AMOUNT.test(line.credit)))
      fail("credit", "Enter a whole amount of at least 1");
    else
      lines.push({
        ledger_account_id: Number(line.account_id),
        debit: hasDebit ? String(line.debit) : "0",
        credit: hasCredit ? String(line.credit) : "0",
      });
  });
  if (!lineProblems && lines.length === sent.length && sent.length >= 2) {
    const gap = lines.reduce((sum, line) => sum + BigInt(line.debit) - BigInt(line.credit), ZERO);
    if (gap !== ZERO)
      problems.push({
        field: "lines",
        message: `Debits and credits differ by ${formatKes(currency, gap < ZERO ? -gap : gap)}`,
      });
  }
  return problems.length ? invalid(problems) : { lines, currency, description, reference };
}

const countBy = <T>(rows: T[], key: (row: T) => string) => {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[key(row)] = (counts[key(row)] ?? 0) + 1;
  return counts;
};

/** The query's keys are all allowed and its paging in range; undefined otherwise (→ 422). */
function listQuery(query: URLSearchParams, allowed: string[]) {
  const keys = new Set(["page", "pageSize", ...allowed]);
  if ([...query.keys()].some((key) => !keys.has(key))) return undefined;
  const from = query.get("from");
  const to = query.get("to");
  if ((from && Number.isNaN(Date.parse(from))) || (to && Number.isNaN(Date.parse(to))))
    return undefined;
  const paging = pageParams(query);
  return paging && { ...paging, from: from && Date.parse(from), to: to && Date.parse(to) };
}
const inRange = (at: string, range: { from: number | "" | null; to: number | "" | null }) =>
  (!range.from || Date.parse(at) >= range.from) && (!range.to || Date.parse(at) < range.to);

export function handleLedgerAdjustments(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "ledger") return undefined;
  const isGet = request.method === "GET";
  const ledgerView = hasPermission(grants, P.ledgerView);
  const adjust = hasPermission(grants, P.ledgerAdjust);
  const body = (request.body ?? {}) as Record<string, unknown>;

  if (parts[1] === "entries" && parts.length === 2) {
    if (!isGet) return envelope(404);
    if (!ledgerView) return envelope(403);
    const range = listQuery(query, ["entry_type", "from", "to"]);
    const type = query.get("entry_type");
    if (!range || (type !== null && type !== "REVERSAL" && type !== "ADJUSTMENT"))
      return envelope(422);
    const rows = store.ledger_entry
      .filter(
        (entry) =>
          (type
            ? entry.entry_type === type
            : entry.entry_type === "REVERSAL" || entry.entry_type === "ADJUSTMENT") &&
          inRange(entry.created_at, range)
      )
      .sort(
        (a, b) => b.created_at.localeCompare(a.created_at) || b.ledger_entry_id - a.ledger_entry_id
      )
      .map((entry) => entryRow(store, entry));
    return envelope(200, pageOf(rows, range.page, range.pageSize));
  }

  if (parts[1] === "entries" && parts.length === 3 && isGet) {
    if (!ledgerView) return envelope(403);
    const entry = store.ledger_entry.find((row) => row.ledger_entry_id === Number(parts[2]));
    return entry ? envelope(200, entryDetail(store, entry, grants)) : envelope(404);
  }

  if (parts[1] === "entries" && parts.length === 4 && parts[3] === "reversal") {
    if (request.method !== "POST") return envelope(404);
    if (!adjust) return envelope(403);
    return idempotent(store, userId, request.idempotencyKey, body, () => {
      const entry = store.ledger_entry.find((row) => row.ledger_entry_id === Number(parts[2]));
      if (!entry) return envelope(404);
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 3 || reason.length > 255)
        return invalid([{ field: "reason", message: "Give a reason of 3 to 255 characters" }]);
      const reversal = reversalOf(store, entry.ledger_entry_id);
      if (reversal)
        return refused(409, "uq_le_reverses", `Already reversed by LE-${reversal.ledger_entry_id}`);
      if (HOLD_ENTRY_TYPES.has(entry.entry_type))
        return refused(
          422,
          "HOLD_ENTRY",
          "This entry belongs to a payout hold; correct it through the payout"
        );
      const posted = postEntry(store, {
        entry_type: "REVERSAL",
        source_system: "LEDGER",
        source_reference: entry.source_reference,
        idempotency_key: `REVERSAL:${entry.ledger_entry_id}`,
        description: reason,
        created_by: `staff:${userId}`,
        reverses_entry_id: entry.ledger_entry_id,
        lines: linesOfEntry(store, entry.ledger_entry_id).map((line) => ({
          ledger_account_id: line.ledger_account_id,
          debit: line.credit,
          credit: line.debit,
        })),
      });
      if ("refusal" in posted) return posted.refusal;
      writeAudit(store, {
        user_account_id: userId,
        action: "LEDGER_ENTRY_REVERSED",
        entity_type: "ledger_entry",
        entity_id: entry.ledger_entry_id,
        new_values: { reversal_entry_id: posted.entry.ledger_entry_id, reason },
      });
      return envelope(201, entryDetail(store, posted.entry, grants));
    });
  }

  if (parts[1] !== "adjustments") return undefined;

  if (parts.length === 2 && isGet) {
    if (!ledgerView) return envelope(403);
    const range = listQuery(query, ["status", "currency", "from", "to"]);
    const status = query.get("status") ?? "PENDING_APPROVAL";
    if (!range || !(STATUSES as readonly string[]).includes(status)) return envelope(422);
    const currency = query.get("currency");
    const rows = store.ledger_adjustment
      .filter(
        (row) =>
          row.status === status &&
          (!currency || row.currency === currency) &&
          inRange(row.created_at, range)
      )
      .sort((a, b) => {
        const order = a.created_at.localeCompare(b.created_at) || a.id - b.id;
        return status === "PENDING_APPROVAL" ? order : -order;
      })
      .map((row) => adjustmentRow(store, row));
    return envelope(200, {
      ...pageOf(rows, range.page, range.pageSize),
      totals: countBy(store.ledger_adjustment, (row) => row.status),
    });
  }

  if (parts.length === 2 && request.method === "POST") {
    if (!adjust) return envelope(403);
    return idempotent(store, userId, request.idempotencyKey, body, () => {
      const read = readAdjustment(store, body);
      if ("resultCode" in read) return read;
      const now = nowIso();
      const row: LedgerAdjustmentRow = {
        id: Math.max(0, ...store.ledger_adjustment.map((item) => item.id)) + 1,
        status: "PENDING_APPROVAL",
        currency: read.currency,
        description: read.description,
        source_reference: read.reference,
        lines: read.lines,
        requested_by: userId,
        decided_by: null,
        decided_at: null,
        decision_reason: null,
        ledger_entry_id: null,
        created_at: now,
        updated_at: now,
      };
      store.ledger_adjustment.push(row);
      writeAudit(store, {
        user_account_id: userId,
        action: "LEDGER_ADJUSTMENT_PREPARED",
        entity_type: "ledger_adjustment",
        entity_id: row.id,
        new_values: {
          currency: row.currency,
          source_reference: row.source_reference,
          lines: row.lines,
        },
      });
      return envelope(201, adjustmentView(store, row, userId, grants));
    });
  }

  const row = store.ledger_adjustment.find((item) => item.id === Number(parts[2]));

  if (parts.length === 3 && isGet) {
    if (!ledgerView) return envelope(403);
    return row ? envelope(200, adjustmentView(store, row, userId, grants)) : envelope(404);
  }

  if (parts.length === 4 && parts[3] === "decision") {
    if (request.method !== "POST") return envelope(404);
    if (!adjust) return envelope(403);
    return idempotent(store, userId, request.idempotencyKey, body, () => {
      if (!row) return envelope(404);
      if (body.decision !== "APPROVED" && body.decision !== "REJECTED")
        return invalid([{ field: "decision", message: "Approve or reject" }]);
      if (!isCurrentVersion(body.updated_at, row.updated_at) || row.status !== "PENDING_APPROVAL")
        return envelope(
          409,
          adjustmentView(store, row, userId, grants),
          "Changed by someone else",
          {
            errorCode: "STALE_VERSION",
          }
        );
      if (row.requested_by === userId)
        return refused(
          403,
          "ck_adj_four_eyes",
          "You prepared this adjustment; another person in Finance must decide"
        );
      const now = nowIso();
      if (body.decision === "REJECTED") {
        const reason = typeof body.reason === "string" ? body.reason.trim() : "";
        if (reason.length < 3 || reason.length > 255)
          return invalid([{ field: "reason", message: "Give a reason of 3 to 255 characters" }]);
        Object.assign(row, {
          status: "REJECTED",
          decided_by: userId,
          decided_at: now,
          decision_reason: reason,
          updated_at: now,
        });
        writeAudit(store, {
          user_account_id: userId,
          action: "LEDGER_ADJUSTMENT_REJECTED",
          entity_type: "ledger_adjustment",
          entity_id: row.id,
          old_values: { status: "PENDING_APPROVAL" },
          new_values: { status: "REJECTED", reason },
        });
        return envelope(200, adjustmentView(store, row, userId, grants));
      }
      const posted = postEntry(store, {
        entry_type: "ADJUSTMENT",
        source_system: "OPS",
        source_reference: row.source_reference,
        idempotency_key: `ADJUSTMENT:${row.id}`,
        description: row.description,
        created_by: `staff:${row.requested_by}`,
        reverses_entry_id: null,
        lines: row.lines,
      });
      if ("refusal" in posted) return posted.refusal;
      Object.assign(row, {
        status: "POSTED",
        decided_by: userId,
        decided_at: now,
        ledger_entry_id: posted.entry.ledger_entry_id,
        updated_at: now,
      });
      writeAudit(store, {
        user_account_id: userId,
        action: "LEDGER_ADJUSTMENT_APPROVED",
        entity_type: "ledger_adjustment",
        entity_id: row.id,
        old_values: { status: "PENDING_APPROVAL" },
        new_values: { status: "POSTED", ledger_entry_id: posted.entry.ledger_entry_id },
      });
      return envelope(200, adjustmentView(store, row, userId, grants));
    });
  }

  return envelope(404);
}
