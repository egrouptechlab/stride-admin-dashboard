import type { KycCheck, MockStore, Organisation, OrganisationProduct } from "@/types/db";
import { personOf } from "./routes/accounts";

// Derived onboarding state (spec ONB-01, ONB-02; contract → Onboarding). Nothing here is stored:
// the BFF computes it from identity rows, the services' sync state and the audit log.

export const STAGES = [
  "CAPTURED",
  "KYB_IN_REVIEW",
  "KYB_REJECTED",
  "APPROVED",
  "CONFIGURING",
  "LIVE",
] as const;
export type Stage = (typeof STAGES)[number];

export const FEATURE_PRODUCTS = { COLLECTION: "PSP_COLLECTION", PAYOUT: "PSP_PAYOUT" } as const;
export type FeatureName = keyof typeof FEATURE_PRODUCTS;

/** The merchant's `psp` row: its status is the KYB status. */
export const pspRow = (store: MockStore, organisationId: number) =>
  store.organisation_product.find(
    (row) => row.organisation_id === organisationId && row.product_code === "psp" && !row.is_deleted
  );

export const featureRows = (store: MockStore, organisationId: number) =>
  store.organisation_product.filter(
    (row) => row.organisation_id === organisationId && row.product_code !== "psp" && !row.is_deleted
  );

export const documentsOf = (store: MockStore, organisationId: number) =>
  store.kyc_document.filter((row) => row.organisation_id === organisationId && !row.is_deleted);

/** Whether the feature's service has the merchant yet (its `identity_synced_at`). */
export const isSynced = (row: OrganisationProduct, now = Date.now()) =>
  row.synced_at !== null && Date.parse(row.synced_at) <= now;

export function stageOf(store: MockStore, organisation: Organisation, now = Date.now()): Stage {
  const kyb = pspRow(store, organisation.id)?.status ?? "PENDING";
  if (kyb === "REJECTED") return "KYB_REJECTED";
  if (kyb !== "ACTIVE")
    return documentsOf(store, organisation.id).length ? "KYB_IN_REVIEW" : "CAPTURED";
  const features = featureRows(store, organisation.id);
  if (!features.length) return "APPROVED";
  return features.some((row) => isFeatureLive(store, organisation, row, now))
    ? "LIVE"
    : "CONFIGURING";
}

/**
 * Whether a feature is usable in its service (spec ONB-01, Live): the merchant ACTIVE in identity,
 * the feature ACTIVE and synced, and for collection an ACTIVE service and an ACTIVE paybill link,
 * for payout `payouts_enabled`.
 */
export function isFeatureLive(
  store: MockStore,
  organisation: Organisation,
  row: OrganisationProduct,
  now = Date.now()
): boolean {
  if (row.status !== "ACTIVE" || !isSynced(row, now)) return false;
  if (effectiveStatus(store, organisation) !== "ACTIVE") return false;
  const id = organisation.id;
  if (row.product_code === "PSP_COLLECTION")
    return (
      store.merchant_service.some(
        (service) =>
          service.organisation_id === id && service.status === "ACTIVE" && !service.is_deleted
      ) &&
      store.merchant_collection_account.some(
        (link) => link.organisation_id === id && link.status === "ACTIVE" && !link.is_deleted
      )
    );
  return store.payout_merchant.some(
    (merchant) => merchant.merchant_id === id && merchant.payouts_enabled
  );
}

/** The merchant's collection code, from the collection service (null until it is set up). */
export const merchantCodeOf = (store: MockStore, organisationId: number) =>
  store.collection_merchant.find((row) => row.organisation_id === organisationId)?.merchant_code ??
  null;

/**
 * The merchant's effective PSP status, as identity computes it (spec ONB-02): CLOSED if deleted,
 * else the organisation status if not ACTIVE, else KYB_PENDING until KYB is approved, else
 * SUSPENDED when every feature is, else ACTIVE.
 */
export function effectiveStatus(store: MockStore, organisation: Organisation): string {
  if (organisation.is_deleted) return "CLOSED";
  if (organisation.status !== "ACTIVE") return organisation.status;
  if (pspRow(store, organisation.id)?.status !== "ACTIVE") return "KYB_PENDING";
  const features = featureRows(store, organisation.id);
  if (features.length && features.every((row) => row.status === "SUSPENDED")) return "SUSPENDED";
  return "ACTIVE";
}

export type CheckSubject = "ORGANISATION" | "PERSON" | "DOCUMENT";

export const subjectOf = (check: KycCheck): { type: CheckSubject; id: number } =>
  check.kyc_document_id !== null
    ? { type: "DOCUMENT", id: check.kyc_document_id }
    : check.person_id !== null
      ? { type: "PERSON", id: check.person_id }
      : { type: "ORGANISATION", id: check.organisation_id! };

/** The latest check of each subject of the merchant: what KYB approval looks at (ONB-05). */
export function latestChecks(store: MockStore, organisationId: number): KycCheck[] {
  const latest = new Map<string, KycCheck>();
  for (const check of store.kyc_check) {
    if (check.merchant_id !== organisationId || check.is_deleted) continue;
    const subject = subjectOf(check);
    const key = `${subject.type}:${subject.id}`;
    const seen = latest.get(key);
    if (
      !seen ||
      check.created_at > seen.created_at ||
      (check.created_at === seen.created_at && check.id > seen.id)
    )
      latest.set(key, check);
  }
  return [...latest.values()];
}

/** The staff member who last did `actions` to the merchant, from the audit log. */
export function auditActor(
  store: MockStore,
  organisationId: number,
  actions: readonly string[]
): { id: number; name: string; at: string } | null {
  const row = store.audit_log
    .filter(
      (entry) =>
        entry.entity_type === "organisation" &&
        entry.entity_id === organisationId &&
        actions.includes(entry.action)
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)[0];
  if (!row || row.user_account_id === null) return null;
  const account = store.user_account.find((user) => user.id === row.user_account_id);
  const person = account ? personOf(store, account) : undefined;
  return {
    id: row.user_account_id,
    name: person ? `${person.first_name} ${person.last_name}` : `User #${row.user_account_id}`,
    at: row.created_at,
  };
}

/** The audit row that recorded `action` on one document, for "uploaded by"/"reviewed by". */
export function documentActor(store: MockStore, documentId: number, action: string): string | null {
  const row = store.audit_log
    .filter((entry) => entry.action === action && entry.new_values?.document_id === documentId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)[0];
  if (!row?.user_account_id) return null;
  const account = store.user_account.find((user) => user.id === row.user_account_id);
  if (!account) return null;
  const person = personOf(store, account);
  return `${person.first_name} ${person.last_name}`;
}
