import { randomUUID } from "node:crypto";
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
  type FieldProblem,
} from "../core";
import { listFilter, newest } from "./collections";
import { type ApiEnvelope } from "@/types/api";
import type { BeneficiaryRow, MockStore } from "@/types/db";

// `/payouts/beneficiaries` (contract → Beneficiaries, PAY-06). Numbers only ever leave masked; the
// full number arrives once, when adding, and the mock keeps it only to match duplicates (standing
// in for the HMAC fingerprint). The name-enquiry simulation follows ONB-08's: a number ending 0000
// is not found, 1111 is in another name, anything else matches.

const LIST_KEYS = new Set([
  "sort",
  "page",
  "pageSize",
  "merchant_id",
  "destination_type",
  "verification_status",
  "status",
  "search",
]);
const SORTS: Record<string, (row: BeneficiaryRow) => string> = {
  display_name: (row) => row.display_name.toLowerCase(),
  created_at: (row) => row.created_at,
  updated_at: (row) => row.updated_at,
};
const TYPES = new Set(["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE", "TILL", "PAYBILL"]);
const ENQUIRY_TYPES = new Set(["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE"]);

function personName(store: MockStore, userId: number) {
  const user = store.user_account.find((candidate) => candidate.id === userId);
  const person = user && store.person.find((candidate) => candidate.id === user.person_id);
  return person ? `${person.first_name} ${person.last_name}` : `User ${userId}`;
}

function institutionOf(store: MockStore, row: BeneficiaryRow) {
  if (row.destination_type === "BANK_ACCOUNT") {
    const bank = store.bank.find((candidate) => candidate.bank_code === row.bank_code);
    return bank ? { code: bank.bank_code, name: bank.name } : null;
  }
  if (row.destination_type === "MOBILE_MONEY") {
    const provider = store.payout_provider.find(
      (candidate) => candidate.provider_code === row.mobile_provider
    );
    return provider ? { code: provider.provider_code, name: provider.name } : null;
  }
  return null;
}

const enquiriesOf = (store: MockStore, row: BeneficiaryRow) =>
  store.name_enquiry
    .filter((item) => item.beneficiary_id === row.id)
    .sort((a, b) => b.requested_at.localeCompare(a.requested_at) || b.id - a.id)
    .map((item) => ({
      id: item.id,
      provider: item.provider,
      result: item.result,
      returned_name: item.returned_name,
      match_score: item.match_score,
      requested_at: item.requested_at,
    }));

function beneficiaryRow(store: MockStore, row: BeneficiaryRow) {
  const [last] = enquiriesOf(store, row);
  const by = row.created_by_principal_type;
  const byId = row.created_by_principal_id;
  return {
    public_id: row.public_id,
    merchant_id: row.merchant_id,
    merchant_name:
      store.organisation.find((org) => org.id === row.merchant_id)?.trading_name ?? "—",
    destination_type: row.destination_type,
    country_code: row.country_code,
    display_name: row.display_name,
    destination_masked: row.destination_masked,
    institution: institutionOf(store, row),
    verified_name: row.verified_name,
    verification_status: row.verification_status,
    verified_at: row.verified_at,
    is_settlement_account: row.is_settlement_account,
    status: row.status,
    status_description: row.status_description,
    created_by:
      by && byId !== null
        ? {
            type: by,
            name:
              by === "ORGANISATION_APP"
                ? (store.api_client.find((client) => client.id === byId)?.name ??
                  `API client ${byId}`)
                : personName(store, byId),
          }
        : null,
    last_enquiry: last
      ? {
          result: last.result,
          returned_name: last.returned_name,
          match_score: last.match_score,
          requested_at: last.requested_at,
        }
      : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function beneficiaryDetail(store: MockStore, row: BeneficiaryRow) {
  const payouts = store.payout
    .filter((payout) => payout.beneficiary_id === row.id)
    .map((payout) => payout.created_at)
    .sort();
  return {
    ...beneficiaryRow(store, row),
    enquiries: enquiriesOf(store, row),
    payouts: { count: payouts.length, last_at: payouts.at(-1) ?? null },
  };
}

/** The destination as the provider holds it, and its mask; or the field problems. */
function destinationOf(
  store: MockStore,
  body: Record<string, unknown>
): { destination: string; masked: string } | FieldProblem[] {
  const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string).trim() : "");
  const type = text("destination_type");
  const errors: FieldProblem[] = [];
  const name = text("display_name");
  if (name.length < 2 || name.length > 120)
    errors.push({ field: "display_name", message: "2 to 120 characters" });
  if (!TYPES.has(type)) {
    errors.push({ field: "destination_type", message: "Choose a destination type" });
    return errors;
  }
  let destination = "";
  let masked = "";
  if (type === "MOBILE_MONEY" || type === "PESALINK_PHONE") {
    const phone = toE164Digits(text("phone_number"));
    if (!phone) errors.push({ field: "phone_number", message: "Enter a valid mobile number" });
    if (
      type === "MOBILE_MONEY" &&
      !store.payout_provider.some(
        (provider) =>
          provider.provider_code === text("mobile_provider") &&
          provider.country_code === text("country_code") &&
          provider.provider_type === "MNO" &&
          provider.status === "ACTIVE"
      )
    )
      errors.push({ field: "mobile_provider", message: "Choose the mobile money provider" });
    destination = phone ?? "";
    masked = `••••••${destination.slice(-4)}`;
  } else if (type === "BANK_ACCOUNT") {
    const bank = store.bank.find(
      (candidate) =>
        candidate.bank_code === text("bank_code") &&
        candidate.country_code === text("country_code") &&
        candidate.status === "ACTIVE" &&
        (candidate.pesalink_enabled || candidate.eft_enabled)
    );
    if (!bank) errors.push({ field: "bank_code", message: "Choose a bank" });
    const number = text("account_number").replace(/\s+/g, "");
    const patternValid =
      !bank?.account_number_pattern ||
      new RegExp(`^(?:${bank.account_number_pattern})$`).test(number);
    if (!/^\d{6,20}$/.test(number) || !patternValid)
      errors.push({ field: "account_number", message: "6 to 20 digits" });
    destination = number;
    masked = `••••••${number.slice(-4)}`;
  } else {
    const shortcode = text("business_shortcode");
    if (!/^\d{5,7}$/.test(shortcode))
      errors.push({ field: "business_shortcode", message: "5 to 7 digits" });
    const ref = text("business_account_ref");
    if (type === "PAYBILL" && (ref.length < 1 || ref.length > 40))
      errors.push({ field: "business_account_ref", message: "1 to 40 characters" });
    destination = type === "PAYBILL" ? `${shortcode}:${ref}` : shortcode;
    masked = type === "PAYBILL" ? `${shortcode} · ••••${ref.slice(-4)}` : shortcode;
  }
  return errors.length ? errors : { destination, masked };
}

const fingerprint = (row: Pick<BeneficiaryRow, "destination_type" | "destination">) =>
  `${row.destination_type}:${row.destination}`;

export function handlePayoutBeneficiaries(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "payouts" || parts[1] !== "beneficiaries") return undefined;
  if (!hasPermission(grants, P.payoutView)) return envelope(403);

  if (request.method === "GET" && parts.length === 2) {
    const filter = listFilter(query, LIST_KEYS);
    if (!filter) return envelope(422);
    const search = query.get("search")?.trim().toLowerCase();
    const rows = store.beneficiary
      .filter(
        (row) =>
          filter.equals("merchant_id", row.merchant_id) &&
          filter.equals("destination_type", row.destination_type) &&
          filter.equals("verification_status", row.verification_status) &&
          filter.equals("status", row.status) &&
          (!search ||
            row.display_name.toLowerCase().includes(search) ||
            (row.verified_name ?? "").toLowerCase().includes(search))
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
    for (const row of store.beneficiary)
      totals[row.verification_status] = (totals[row.verification_status] ?? 0) + 1;
    totals.disabled = store.beneficiary.filter((row) => row.status === "DISABLED").length;
    return envelope(200, {
      ...pageOf(
        sorted.map((row) => beneficiaryRow(store, row)),
        filter.page,
        filter.pageSize
      ),
      totals,
    });
  }

  if (request.method === "GET" && parts.length === 3) {
    const row = store.beneficiary.find((candidate) => candidate.public_id === parts[2]);
    return row ? envelope(200, beneficiaryDetail(store, row)) : envelope(404);
  }

  if (request.method !== "POST") return envelope(422);
  if (!hasPermission(grants, P.beneficiaryManage)) return envelope(403);
  const body = (request.body ?? {}) as Record<string, unknown>;

  if (parts.length === 2) {
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      const merchantId = Number(body.merchant_id);
      const merchant = store.payout_merchant.find((row) => row.merchant_id === merchantId);
      if (!merchant)
        return refused(422, "PAYOUTS_DISABLED", "This merchant doesn't have the payout feature");
      const country = typeof body.country_code === "string" ? body.country_code : "";
      if (!/^[A-Z]{2}$/.test(country))
        return invalid([{ field: "country_code", message: "A two-letter country code" }]);
      const checked = destinationOf(store, body);
      if (Array.isArray(checked)) return invalid(checked);
      const type = body.destination_type as string;
      const existing = store.beneficiary.find(
        (row) =>
          row.merchant_id === merchantId &&
          fingerprint(row) ===
            fingerprint({ destination_type: type, destination: checked.destination })
      );
      if (existing)
        return envelope(
          422,
          { existing: { public_id: existing.public_id, display_name: existing.display_name } },
          "This merchant already has this destination",
          { errorCode: "DUPLICATE" }
        );
      const now = nowIso();
      const row: BeneficiaryRow = {
        id: Math.max(0, ...store.beneficiary.map((item) => item.id)) + 1,
        public_id: randomUUID(),
        merchant_id: merchantId,
        destination_type: type,
        country_code: country,
        display_name: (body.display_name as string).trim(),
        destination: checked.destination,
        destination_masked: checked.masked,
        bank_code: type === "BANK_ACCOUNT" ? (body.bank_code as string).trim() : null,
        mobile_provider: type === "MOBILE_MONEY" ? (body.mobile_provider as string).trim() : null,
        business_shortcode:
          type === "TILL" || type === "PAYBILL" ? (body.business_shortcode as string).trim() : null,
        business_account_ref:
          type === "PAYBILL" ? (body.business_account_ref as string).trim() : null,
        verified_name: null,
        verification_status: "UNVERIFIED",
        verified_at: null,
        is_settlement_account: false,
        status: "ACTIVE",
        status_description: null,
        created_by_principal_type: "PLATFORM_STAFF",
        created_by_principal_id: userId,
        created_at: now,
        updated_at: now,
      };
      store.beneficiary.push(row);
      writeAudit(store, {
        user_account_id: userId,
        action: "BENEFICIARY_ADDED",
        entity_type: "beneficiary",
        entity_id: row.id,
        organisation_id: merchantId,
        new_values: {
          beneficiary_id: row.public_id,
          destination_type: type,
          display_name: row.display_name,
          destination: row.destination_masked,
        },
      });
      return envelope(201, beneficiaryRow(store, row), "Beneficiary added, not yet verified");
    });
  }

  if (parts.length !== 4) return envelope(404);
  const row = store.beneficiary.find((candidate) => candidate.public_id === parts[2]);
  if (!row) return envelope(404);
  const action = parts[3];

  if (action === "name-enquiry")
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      if (!ENQUIRY_TYPES.has(row.destination_type))
        return refused(422, "NOT_SUPPORTED", "Tills and paybills have no name enquiry");
      if (!isCurrentVersion(body.updated_at, row.updated_at))
        return refused(409, "STALE_VERSION", "Changed by someone else");
      const now = nowIso();
      const notFound = row.destination.endsWith("0000");
      const partial = row.destination.endsWith("1111");
      const result = notFound ? "ACCOUNT_NOT_FOUND" : partial ? "PARTIAL_MATCH" : "MATCH";
      const returned = notFound ? null : partial ? "A N OTHER" : row.display_name.toUpperCase();
      store.name_enquiry.push({
        id: Math.max(0, ...store.name_enquiry.map((item) => item.id)) + 1,
        beneficiary_id: row.id,
        provider:
          row.destination_type === "MOBILE_MONEY"
            ? (row.mobile_provider ?? "PROVIDER")
            : "PESALINK",
        returned_name: returned,
        match_score: notFound ? null : partial ? 41 : 96,
        result,
        requested_at: now,
      });
      const status = result === "MATCH" ? "VERIFIED" : notFound ? "FAILED" : "NAME_MISMATCH";
      Object.assign(row, {
        verification_status: status,
        verified_name: status === "VERIFIED" ? returned : null,
        verified_at: status === "VERIFIED" ? now : null,
        // An account that no longer verifies can't stay the settlement account.
        is_settlement_account: status === "VERIFIED" ? row.is_settlement_account : false,
        updated_at: now,
      });
      writeAudit(store, {
        user_account_id: userId,
        action: "NAME_ENQUIRY_RUN",
        entity_type: "beneficiary",
        entity_id: row.id,
        organisation_id: row.merchant_id,
        new_values: { beneficiary_id: row.public_id, result, verification_status: status },
      });
      return envelope(
        200,
        beneficiaryRow(store, row),
        status === "VERIFIED"
          ? `Verified: the account is in the name ${returned}`
          : status === "NAME_MISMATCH"
            ? `The account is in another name (${returned})`
            : "The provider couldn't find this account"
      );
    });

  if (action === "status")
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      const status = body.status;
      if (status !== "ACTIVE" && status !== "DISABLED")
        return invalid([{ field: "status", message: "Active or disabled" }]);
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 3 || reason.length > 255)
        return invalid([{ field: "reason", message: "Say why (3 to 255 characters)" }]);
      if (!isCurrentVersion(body.updated_at, row.updated_at))
        return refused(409, "STALE_VERSION", "Changed by someone else");
      if (row.status === status) return refused(422, "NO_CHANGE", "Already in that status");
      if (status === "DISABLED" && row.is_settlement_account)
        return refused(
          422,
          "SETTLEMENT_ACCOUNT",
          "This is the merchant's settlement account: designate another before disabling it"
        );
      const now = nowIso();
      const before = row.status;
      Object.assign(row, {
        status,
        status_description: status === "DISABLED" ? reason : null,
        updated_at: now,
      });
      writeAudit(store, {
        user_account_id: userId,
        action: status === "DISABLED" ? "BENEFICIARY_DISABLED" : "BENEFICIARY_ENABLED",
        entity_type: "beneficiary",
        entity_id: row.id,
        organisation_id: row.merchant_id,
        old_values: { status: before },
        new_values: { status, reason },
      });
      return envelope(
        200,
        beneficiaryRow(store, row),
        status === "DISABLED" ? "Beneficiary disabled" : "Beneficiary re-enabled"
      );
    });
  return envelope(404);
}
