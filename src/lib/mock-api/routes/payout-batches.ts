import { createHash, randomUUID } from "node:crypto";
import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { toE164Digits } from "../../phone";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  isCurrentVersion,
  nowIso,
  pageOf,
  refused,
  sortedBy,
  writeAudit,
  sumMoney,
} from "../core";
import { listFilter, newest } from "./collections";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, PayoutBatchRow, PayoutRow } from "@/types/db";

// `/payouts/batches` (contract → Bulk payout files, PAY-02). The mock stands in for the BFF, so it
// parses and validates the CSV here; the portal never reads the file. CSV only, one template for
// every destination type, a file with any invalid row rejected whole, 5,000 rows and 5 MB at most
// (decided 2026-11-12).

export const TEMPLATE_COLUMNS = [
  "client_reference",
  "destination_type",
  "recipient_name",
  "phone_number",
  "bank_code",
  "account_number",
  "shortcode",
  "account_reference",
  "amount",
  "purpose",
  "narration",
] as const;
type Column = (typeof TEMPLATE_COLUMNS)[number];
type Row = Record<Column, string>;
type RowError = { row: number; field: string; code: string; message: string };

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;
const DESTINATIONS = new Set(["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE", "TILL", "PAYBILL"]);
const PURPOSES = new Set(["DISBURSEMENT", "SALARY", "SUPPLIER", "REFUND", "OTHER"]);
const CANCELLABLE = new Set([
  "RECEIVED",
  "VALIDATING",
  "VALIDATED",
  "PENDING_APPROVAL",
  "APPROVED",
]);
const SUCCEEDED = new Set(["SUCCESS"]);
const FAILED = new Set(["FAILED", "CANCELLED", "RETURNED"]);
const LIST_KEYS = new Set([
  "sort",
  "page",
  "pageSize",
  "status",
  "merchant_id",
  "from",
  "to",
  "search",
]);
const SORTS: Record<string, (row: PayoutBatchRow) => string | bigint> = {
  created_at: (row) => row.created_at,
  total_amount: (row) => BigInt(row.total_amount),
};

/** A minimal CSV reader: commas, double-quoted fields with "" escapes, CRLF or LF. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

const maskLast4 = (value: string) => `••••${value.replace(/\D/g, "").slice(-4)}`;

/** The payout service's fee for an amount: the merchant's plan for the destination, else 0. */
function feeFor(store: MockStore, merchantId: number, destination: string, amount: bigint) {
  const now = nowIso();
  const windows = store.fee_plan_window.filter(
    (row) =>
      row.service === "PAYOUT" &&
      row.organisation_id === merchantId &&
      row.effective_from <= now &&
      (!row.effective_to || row.effective_to > now)
  );
  const window =
    windows.find((row) => row.destination_type === destination) ??
    windows.find((row) => row.destination_type === null);
  const tier = window
    ? store.fee_plan_tier.find(
        (row) =>
          row.fee_plan_id === window.fee_plan_id &&
          BigInt(row.min_amount) <= amount &&
          (!row.max_amount || amount <= BigInt(row.max_amount))
      )
    : undefined;
  const plan = window
    ? store.fee_plan.find(
        (row) =>
          row.id === window.fee_plan_id && row.service === "PAYOUT" && row.status === "ACTIVE"
      )
    : undefined;
  if (!tier || !plan) return BigInt(0);
  const numerator = amount * BigInt(tier.percent_bps);
  const divisor = BigInt(10000);
  const roundingMode = plan.rounding_mode ?? "HALF_UP";
  const percent =
    roundingMode === "UP"
      ? (numerator + divisor - BigInt(1)) / divisor
      : roundingMode === "DOWN"
        ? numerator / divisor
        : (numerator + BigInt(5000)) / divisor;
  let fee = BigInt(tier.fixed_fee) + percent;
  if (fee < BigInt(tier.min_fee)) fee = BigInt(tier.min_fee);
  if (tier.max_fee && fee > BigInt(tier.max_fee)) fee = BigInt(tier.max_fee);
  return fee;
}

function validate(store: MockStore, merchantId: number, rows: Row[], perPayoutLimit: bigint) {
  const errors: RowError[] = [];
  const seen = new Set<string>();
  const existing = new Set(
    store.payout
      .filter((row) => row.organisation_id === merchantId)
      .map((row) => row.client_reference)
  );
  rows.forEach((row, index) => {
    const number = index + 1;
    const add = (field: string, code: string, message: string) =>
      errors.push({ row: number, field, code, message });
    const reference = row.client_reference.trim();
    if (reference.length < 3 || reference.length > 64)
      add("client_reference", "INVALID_REFERENCE", "3 to 64 characters");
    else if (seen.has(reference) || existing.has(reference))
      add("client_reference", "DUPLICATE", "Already used in this file or by this merchant");
    seen.add(reference);
    const type = row.destination_type.trim();
    if (!DESTINATIONS.has(type))
      add(
        "destination_type",
        "INVALID_DESTINATION_TYPE",
        "Use a destination type from the template"
      );
    const name = row.recipient_name.trim();
    if (name.length < 2 || name.length > 120)
      add("recipient_name", "INVALID_NAME", "2 to 120 characters");
    if ((type === "MOBILE_MONEY" || type === "PESALINK_PHONE") && !toE164Digits(row.phone_number))
      add("phone_number", "INVALID_PHONE", "Not a Kenyan mobile number");
    if (type === "BANK_ACCOUNT") {
      const bank = store.bank.find(
        (candidate) => candidate.bank_code === row.bank_code.trim() && candidate.status === "ACTIVE"
      );
      if (!bank) add("bank_code", "UNKNOWN_BANK", "No such bank");
      if (!/^\d{6,20}$/.test(row.account_number.trim()))
        add("account_number", "INVALID_ACCOUNT", "6 to 20 digits");
    }
    if ((type === "TILL" || type === "PAYBILL") && !/^\d{5,7}$/.test(row.shortcode.trim()))
      add("shortcode", "INVALID_SHORTCODE", "5 to 7 digits");
    if (type === "PAYBILL" && !row.account_reference.trim())
      add("account_reference", "REQUIRED", "The paybill account reference");
    const amount = row.amount.trim();
    if (!/^\d+$/.test(amount) || BigInt(amount) < BigInt(1))
      add("amount", "INVALID_AMOUNT", "A whole amount of at least 1");
    else if (BigInt(amount) > perPayoutLimit)
      add("amount", "OVER_LIMIT", "Over the merchant's per-payout limit");
    if (!PURPOSES.has(row.purpose.trim()))
      add("purpose", "INVALID_PURPOSE", "Use a purpose from the template");
    if (row.narration.length > 100) add("narration", "TOO_LONG", "At most 100 characters");
  });
  return errors;
}

function personName(store: MockStore, userId: number) {
  const user = store.user_account.find((candidate) => candidate.id === userId);
  const person = user && store.person.find((candidate) => candidate.id === user.person_id);
  return person ? `${person.first_name} ${person.last_name}` : `User ${userId}`;
}

function batchRow(store: MockStore, batch: PayoutBatchRow) {
  const payouts = store.payout.filter((row) => row.payout_batch_id === batch.id);
  const sum = (rows: PayoutRow[]) =>
    String(rows.reduce((total, row) => total + BigInt(row.amount), BigInt(0)));
  const pick = (test: (row: PayoutRow) => boolean) => {
    const rows = payouts.filter(test);
    return { count: rows.length, amount: sum(rows) };
  };
  return {
    public_id: batch.public_id,
    merchant_id: batch.organisation_id,
    merchant_name:
      store.organisation.find((org) => org.id === batch.organisation_id)?.trading_name ?? "—",
    client_batch_reference: batch.client_batch_reference,
    source: batch.source,
    file_name: batch.file_name,
    currency: batch.currency,
    item_count: batch.item_count,
    total_amount: batch.total_amount,
    status: batch.status,
    created_by: {
      type: batch.created_by_principal_type,
      name:
        batch.created_by_principal_type === "ORGANISATION_APP"
          ? (store.api_client.find((client) => client.id === batch.created_by_principal_id)?.name ??
            "API client")
          : personName(store, batch.created_by_principal_id),
    },
    summary: {
      succeeded: pick((row) => SUCCEEDED.has(row.status)),
      failed: pick((row) => FAILED.has(row.status)),
      pending: pick((row) => !SUCCEEDED.has(row.status) && !FAILED.has(row.status)),
    },
    created_at: batch.created_at,
    updated_at: batch.updated_at,
    completed_at: batch.completed_at,
  };
}

function batchDetail(store: MockStore, batch: PayoutBatchRow) {
  const invalidRows = new Set(batch.validation_errors.map((error) => error.row)).size;
  return {
    ...batchRow(store, batch),
    validation: {
      rows: batch.item_count,
      invalid_rows: invalidRows,
      errors: batch.validation_errors,
    },
    rejected_by: batch.rejected_by,
    can_cancel: CANCELLABLE.has(batch.status),
  };
}

export function handlePayoutBatches(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "payouts" || parts[1] !== "batches") return undefined;
  if (!hasPermission(grants, P.payoutView)) return envelope(403);

  if (request.method === "GET" && parts.length === 2) {
    const filter = listFilter(query, LIST_KEYS);
    if (!filter) return envelope(422);
    const search = query.get("search")?.trim().toLowerCase();
    const rows = store.payout_batch
      .filter(
        (row) =>
          filter.equals("status", row.status) &&
          filter.equals("merchant_id", row.organisation_id) &&
          filter.within(row.created_at) &&
          (!search ||
            row.client_batch_reference.toLowerCase().includes(search) ||
            (row.file_name ?? "").toLowerCase().includes(search))
      )
      .sort(newest((row) => row.created_at));
    const sorted = sortedBy(
      rows,
      query,
      SORTS,
      newest((row) => row.created_at)
    );
    if (!sorted) return envelope(422, null, "The list can't be sorted by that");
    const totals: Record<string, number> = {};
    for (const row of store.payout_batch) totals[row.status] = (totals[row.status] ?? 0) + 1;
    return envelope(200, {
      ...pageOf(
        sorted.map((row) => batchRow(store, row)),
        filter.page,
        filter.pageSize
      ),
      totals,
      money: { total: sumMoney(rows, (row) => ({ ...row, amount: row.total_amount })) },
    });
  }

  if (request.method === "GET" && parts.length === 3) {
    const batch = store.payout_batch.find((row) => row.public_id === parts[2]);
    return batch ? envelope(200, batchDetail(store, batch)) : envelope(404);
  }

  if (request.method === "POST" && parts.length === 2) {
    if (!hasPermission(grants, P.payoutUpload)) return envelope(403);
    const body = (request.body ?? {}) as {
      merchant_id?: unknown;
      client_batch_reference?: unknown;
      currency?: unknown;
      file?: {
        name?: unknown;
        mime_type?: unknown;
        size_bytes?: unknown;
        content_base64?: unknown;
      };
    };
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      const merchantId = Number(body.merchant_id);
      const reference =
        typeof body.client_batch_reference === "string" ? body.client_batch_reference.trim() : "";
      if (!/^[A-Za-z0-9._-]{3,64}$/.test(reference))
        return invalid([
          { field: "client_batch_reference", message: "3 to 64 letters, digits, dots, dashes" },
        ]);
      const currency = typeof body.currency === "string" ? body.currency : "";
      if (!/^[A-Z]{3}$/.test(currency))
        return invalid([{ field: "currency", message: "A currency code" }]);
      const merchant = store.payout_merchant.find((row) => row.merchant_id === merchantId);
      if (!merchant || !merchant.payouts_enabled)
        return refused(422, "PAYOUTS_DISABLED", "This merchant can't pay out");
      const upload = body.file ?? {};
      const name = typeof upload.name === "string" ? upload.name : "";
      if (!name.toLowerCase().endsWith(".csv") || !/csv|plain/.test(String(upload.mime_type)))
        return refused(422, "NOT_CSV", "Upload the CSV template");
      const content = Buffer.from(String(upload.content_base64 ?? ""), "base64");
      if (Number(upload.size_bytes) > MAX_BYTES || content.length > MAX_BYTES)
        return refused(422, "FILE_TOO_LARGE", "The file is over 5 MB");
      const sha = createHash("sha256").update(content).digest("hex");
      const sameFile = store.payout_batch.find(
        (row) => row.organisation_id === merchantId && row.file_sha256 === sha
      );
      if (sameFile)
        return envelope(
          409,
          {
            existing: {
              public_id: sameFile.public_id,
              client_batch_reference: sameFile.client_batch_reference,
            },
          },
          "This file was already uploaded for this merchant",
          { errorCode: "DUPLICATE_FILE" }
        );
      const sameReference = store.payout_batch.find(
        (row) => row.organisation_id === merchantId && row.client_batch_reference === reference
      );
      if (sameReference)
        return envelope(
          409,
          {
            existing: {
              public_id: sameReference.public_id,
              client_batch_reference: sameReference.client_batch_reference,
            },
          },
          "This merchant already has a batch with that reference",
          { errorCode: "DUPLICATE_REFERENCE" }
        );
      const table = parseCsv(content.toString("utf8").replace(/^﻿/, ""));
      const header = (table[0] ?? []).map((cell) => cell.trim());
      if (
        header.length !== TEMPLATE_COLUMNS.length ||
        TEMPLATE_COLUMNS.some((column, index) => header[index] !== column)
      )
        return refused(422, "BAD_HEADER", "The columns aren't the template's");
      const body_rows = table.slice(1);
      if (!body_rows.length) return refused(422, "EMPTY_FILE", "The file has no payouts");
      if (body_rows.length > MAX_ROWS)
        return refused(422, "TOO_MANY_ROWS", "At most 5,000 payouts in a file");
      const rows = body_rows.map(
        (cells) =>
          Object.fromEntries(
            TEMPLATE_COLUMNS.map((column, index) => [column, cells[index] ?? ""])
          ) as Row
      );
      const errors = validate(store, merchantId, rows, BigInt(merchant.per_payout_limit));
      const at = nowIso();
      const total = rows.reduce(
        (sum, row) =>
          sum + (/^\d+$/.test(row.amount.trim()) ? BigInt(row.amount.trim()) : BigInt(0)),
        BigInt(0)
      );
      const batch: PayoutBatchRow = {
        id: Math.max(0, ...store.payout_batch.map((row) => row.id)) + 1,
        public_id: randomUUID(),
        organisation_id: merchantId,
        client_batch_reference: reference,
        source: "FILE_UPLOAD",
        file_name: name,
        file_sha256: sha,
        currency,
        item_count: rows.length,
        total_amount: String(total),
        status: errors.length
          ? "REJECTED"
          : merchant.auto_approve_staff_payouts
            ? "APPROVED"
            : "PENDING_APPROVAL",
        created_by_principal_type: "PLATFORM_STAFF",
        created_by_principal_id: userId,
        created_at: at,
        updated_at: at,
        completed_at: errors.length ? at : null,
        validation_errors: errors,
        rejected_by: errors.length ? "VALIDATION" : null,
      };
      store.payout_batch.push(batch);
      if (!errors.length) {
        let id = Math.max(0, ...store.payout.map((row) => row.id));
        for (const row of rows) {
          id += 1;
          const type = row.destination_type.trim();
          const amount = BigInt(row.amount.trim());
          const fee = feeFor(store, merchantId, type, amount);
          const phone = toE164Digits(row.phone_number) ?? null;
          const bank =
            type === "BANK_ACCOUNT"
              ? store.bank.find((candidate) => candidate.bank_code === row.bank_code.trim())
              : undefined;
          store.payout.push({
            id,
            public_id: randomUUID(),
            organisation_id: merchantId,
            client_reference: row.client_reference.trim(),
            payout_batch_id: batch.id,
            purpose: row.purpose.trim(),
            origin_system: "BATCH",
            origin_reference: null,
            beneficiary_id: null,
            destination_type: type,
            country_code: "KE",
            recipient_name: row.recipient_name.trim(),
            msisdn: phone,
            destination_masked:
              phone !== null
                ? `••••••${phone.slice(-4)}`
                : maskLast4(
                    type === "BANK_ACCOUNT"
                      ? row.account_number
                      : row.account_reference || row.shortcode
                  ),
            destination_provider_id: type === "BANK_ACCOUNT" ? null : 1,
            bank_id: bank?.id ?? null,
            currency,
            amount: String(amount),
            fee_amount: String(fee),
            narration: row.narration.trim() || null,
            payout_route_id: null,
            status: batch.status,
            failure_code: null,
            failure_detail: null,
            requested_by_principal_type: "PLATFORM_STAFF",
            requested_by_principal_id: userId,
            scheduled_for: null,
            funds_reserved_at: at,
            submitted_at: null,
            completed_at: null,
            created_at: at,
            updated_at: at,
          });
          store.ledger_hold.push({
            id: Math.max(0, ...store.ledger_hold.map((hold) => hold.id)) + 1,
            hold_reference: `payout:${id}`,
            organisation_id: merchantId,
            currency,
            amount: String(amount + fee),
            status: "ACTIVE",
            created_at: at,
            closed_at: null,
          });
          store.payout_screening.push({
            id: Math.max(0, ...store.payout_screening.map((check) => check.id)) + 1,
            payout_id: id,
            screening_type: "SANCTIONS",
            vendor: "ComplyCheck",
            vendor_reference: `CC-${id}-SAN`,
            result: "CLEAR",
            reviewed_by_principal_id: null,
            review_outcome: null,
            checked_at: at,
          });
        }
      }
      writeAudit(store, {
        user_account_id: userId,
        action: errors.length ? "PAYOUT_BATCH_REJECTED_ON_UPLOAD" : "PAYOUT_BATCH_UPLOADED",
        entity_type: "payout_batch",
        entity_id: batch.id,
        organisation_id: merchantId,
        new_values: {
          client_batch_reference: reference,
          file_name: name,
          item_count: batch.item_count,
          status: batch.status,
        },
      });
      return envelope(
        201,
        batchDetail(store, batch),
        errors.length ? "Some rows are invalid: nothing was created" : "Uploaded"
      );
    });
  }

  if (request.method === "POST" && parts.length === 4 && parts[3] === "cancel") {
    if (!hasPermission(grants, P.payoutUpload)) return envelope(403);
    const batch = store.payout_batch.find((row) => row.public_id === parts[2]);
    if (!batch) return envelope(404);
    const body = (request.body ?? {}) as { reason?: unknown; updated_at?: unknown };
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 3 || reason.length > 255)
        return invalid([{ field: "reason", message: "Say why (3 to 255 characters)" }]);
      if (!CANCELLABLE.has(batch.status))
        return refused(409, "TOO_LATE", "The batch is already being paid out or has ended");
      if (!isCurrentVersion(body.updated_at, batch.updated_at))
        return refused(409, "STALE_VERSION", "Changed by someone else");
      const at = nowIso();
      const before = batch.status;
      batch.status = "CANCELLED";
      batch.updated_at = at;
      batch.completed_at = at;
      for (const payout of store.payout.filter((row) => row.payout_batch_id === batch.id)) {
        payout.status = "CANCELLED";
        payout.updated_at = at;
        payout.completed_at = at;
        const hold = store.ledger_hold.find((row) => row.hold_reference === `payout:${payout.id}`);
        if (hold && hold.status === "ACTIVE") {
          hold.status = "RELEASED";
          hold.closed_at = at;
        }
      }
      writeAudit(store, {
        user_account_id: userId,
        action: "PAYOUT_BATCH_CANCELLED",
        entity_type: "payout_batch",
        entity_id: batch.id,
        organisation_id: batch.organisation_id,
        old_values: { status: before },
        new_values: { status: "CANCELLED", reason },
      });
      return envelope(200, batchDetail(store, batch), "Batch cancelled");
    });
  }
  return envelope(404);
}
