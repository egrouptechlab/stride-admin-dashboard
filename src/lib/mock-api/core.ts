import "server-only";
import { type ApiEnvelope } from "@/types/api";
import type { AuditLog, MockStore } from "@/types/db";

// Shared building blocks for the mock BFF: the envelope, list paging, versions, idempotent
// replays and audit rows, each as docs/psp-api-contract.md describes them.

const DEFAULT_MESSAGES: Record<number, string> = {
  401: "Your session has expired. Sign in again.",
  403: "You don't have permission to do that",
  404: "Record or route not found",
  409: "Changed by someone else. Review the latest version and try again.",
};

export interface FieldProblem {
  field: string;
  message: string;
}

/** A reply in the contract's envelope; `data` is cloned so callers can't reach the store. */
export function envelope(
  resultCode: number,
  data: unknown = null,
  message = resultCode < 400 ? "OK" : (DEFAULT_MESSAGES[resultCode] ?? "Invalid request"),
  extra: { errorCode?: string; errors?: FieldProblem[] } = {}
): ApiEnvelope<unknown> {
  return {
    resultCode,
    success: resultCode < 400,
    message,
    data: structuredClone(data),
    ...(extra.errorCode ? { errorCode: extra.errorCode } : {}),
    ...(extra.errors?.length ? { errors: extra.errors } : {}),
  };
}

/** A 422 naming the fields at fault. */
export const invalid = (errors: FieldProblem[], errorCode = "VALIDATION", message?: string) =>
  envelope(422, null, message ?? "Check the highlighted fields", { errorCode, errors });

/** A refusal with its error code, e.g. 403 `SELF_ACCESS`. */
export const refused = (resultCode: number, errorCode: string, message: string) =>
  envelope(resultCode, null, message, { errorCode });

/** `page`/`pageSize` from a list query, or `undefined` when either is out of range (→ 422). */
export function pageParams(query: URLSearchParams): { page: number; pageSize: number } | undefined {
  const page = Number(query.get("page") ?? 1);
  const pageSize = Number(query.get("pageSize") ?? 25);
  if (!Number.isInteger(page) || page < 1) return undefined;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return undefined;
  return { page, pageSize };
}

/** One page of already filtered and sorted rows, in the contract's list shape. */
export function pageOf<T>(rows: readonly T[], page: number, pageSize: number) {
  return {
    items: rows.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    totalItems: rows.length,
    totalPages: Math.ceil(rows.length / pageSize),
  };
}

/** Newest first on `created_at`, then by id: the default list order (spec X-06). */
export const newestFirst = <T extends { created_at: string; id: number }>(a: T, b: T) =>
  b.created_at.localeCompare(a.created_at) || b.id - a.id;

type SortKey = string | number | bigint | null;

/**
 * A list sorted by its `sort` param (contract → Lists: `field:asc|desc`, comma-separated), using
 * only the fields the list names; `fallback` is its default order and breaks ties. Undefined for a
 * field it doesn't sort by or a malformed param (→ 422). Nulls sort last either way.
 */
export function sortedBy<T>(
  rows: readonly T[],
  query: URLSearchParams,
  fields: Record<string, (row: T) => SortKey>,
  fallback: (a: T, b: T) => number
): T[] | undefined {
  const param = query.get("sort");
  const keys = param ? param.split(",").map((part) => part.split(":")) : [];
  if (
    keys.some(
      ([field, order]) => !Object.hasOwn(fields, field) || (order !== "asc" && order !== "desc")
    )
  )
    return undefined;
  const compare = (a: SortKey, b: SortKey) =>
    a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1;
  return [...rows].sort((a, b) => {
    for (const [field, order] of keys) {
      const left = fields[field](a);
      const right = fields[field](b);
      if (left === null || right === null) {
        const nulls = compare(left, right);
        if (nulls) return nulls;
        continue;
      }
      const result = compare(left, right) * (order === "desc" ? -1 : 1);
      if (result) return result;
    }
    return fallback(a, b);
  });
}

/** Whether an edit's `updated_at` is the version it is changing (contract → Versions). */
export const isCurrentVersion = (sent: unknown, stored: string) =>
  typeof sent === "string" && Date.parse(sent) === Date.parse(stored);

/** The clock the mock writes with, as an ISO string. */
export const nowIso = () => new Date().toISOString();

/** A request body that is a plain object, so its fields can be read. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Object keys sorted at every level, so the same body always compares equal. */
function stable(value: unknown): string {
  return (
    JSON.stringify(value, (_key, entry: unknown) =>
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))
        : entry
    ) ?? "null"
  );
}

const REPLAY_MS = 24 * 3600_000;

/**
 * Runs a write once per `Idempotency-Key` (contract → Idempotency): the same key and body
 * replay the first reply without changing anything; the same key with another body is refused.
 * Keys are per user, so one caller can never replay another's write. `remember` shapes the reply
 * kept for replays: a reply carrying a one-time secret is kept without it (spec ONB-10).
 */
export function idempotent(
  store: MockStore,
  userId: number,
  key: string | undefined,
  body: unknown,
  write: () => ApiEnvelope<unknown>,
  remember: (reply: ApiEnvelope<unknown>) => ApiEnvelope<unknown> = (reply) => reply
): ApiEnvelope<unknown> {
  if (!key) return write();
  const id = `${userId}:${key}`;
  const now = Date.now();
  const seen = store.idempotency.get(id);
  if (seen && now - seen.at <= REPLAY_MS) {
    if (seen.body !== stable(body))
      return refused(
        422,
        "IDEMPOTENCY_CONFLICT",
        "This request was already sent with other details"
      );
    return structuredClone(seen.response) as ApiEnvelope<unknown>;
  }
  const response = write();
  // Only applied writes are remembered: a refused one can be corrected and sent again.
  if (response.success)
    store.idempotency.set(id, {
      userId,
      body: stable(body),
      response: remember(structuredClone(response)),
      at: now,
    });
  return response;
}

/** Keys whose values are masked in audit rows (spec X-05): numbers people can be reached by. */
const MASKED_KEY = /phone|msisdn|id_number|account_number|destination/i;
/** Keys never stored at all. */
const SECRET_KEY = /password|secret|token|hash|_enc$|otp|code_hash/i;

/** Masks a value under a sensitive key: all but its last four characters. */
const maskValue = (value: unknown) =>
  typeof value === "string" && value && !value.includes("•")
    ? `${"•".repeat(Math.max(value.length - 4, 2))}${value.slice(-4)}`
    : value;

/** An audit row's values, with contact and ID numbers masked and secrets dropped. */
export function auditValues(
  values: Record<string, unknown> | null
): Record<string, unknown> | null {
  if (!values) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (SECRET_KEY.test(key)) continue;
    out[key] =
      value && typeof value === "object" && !Array.isArray(value)
        ? auditValues(value as Record<string, unknown>)
        : MASKED_KEY.test(key)
          ? maskValue(value)
          : value;
  }
  return out;
}

/** Records one audit row for a back office write (spec X-05). */
export function writeAudit(
  store: MockStore,
  entry: Pick<AuditLog, "user_account_id" | "action" | "entity_type" | "entity_id"> &
    Partial<Pick<AuditLog, "organisation_id" | "old_values" | "new_values">>
): void {
  store.audit_log.push({
    id: Math.max(0, ...store.audit_log.map((row) => row.id)) + 1,
    user_account_id: entry.user_account_id,
    api_client_id: null,
    organisation_id: entry.organisation_id ?? null,
    channel: "BACK_OFFICE",
    action: entry.action,
    entity_type: entry.entity_type,
    entity_id: entry.entity_id,
    old_values: auditValues(entry.old_values ?? null),
    new_values: auditValues(entry.new_values ?? null),
    ip_address: "127.0.0.1",
    user_agent: "mock",
    created_at: nowIso(),
  });
}

/**
 * Money per currency over a list's filtered rows (contract → Lists → Money cards): how many rows
 * and their amount, and their fees when `fee` is given. Whole-unit strings, summed exactly.
 */
export function sumMoney<T>(
  rows: readonly T[],
  pick: (row: T) => { currency: string; amount: string; fee?: string }
) {
  const out = new Map<
    string,
    { currency: string; count: number; amount: bigint; fee_amount?: bigint }
  >();
  for (const row of rows) {
    const { currency, amount, fee } = pick(row);
    const sum = out.get(currency) ?? {
      currency,
      count: 0,
      amount: BigInt(0),
      ...(fee !== undefined && { fee_amount: BigInt(0) }),
    };
    sum.count += 1;
    sum.amount += BigInt(amount);
    if (fee !== undefined) sum.fee_amount = (sum.fee_amount ?? BigInt(0)) + BigInt(fee);
    out.set(currency, sum);
  }
  return [...out.values()].map(({ fee_amount, ...sum }) => ({
    ...sum,
    amount: String(sum.amount),
    ...(fee_amount !== undefined && { fee_amount: String(fee_amount) }),
  }));
}
