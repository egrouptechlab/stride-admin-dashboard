// The mock BFF's in-memory tables. Identity rows mirror docs/sql/identity.sql; the service rows
// (collection, payout, ledger) carry only the columns the portal's mock routes need so far.
// Dates are ISO-8601 UTC strings. Raw phone numbers live here only so the mock can match a
// search, standing in for the services' HMAC columns: no route ever returns them.

/** Columns every identity row has. */
export interface Tracked {
  id: number;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface Person extends Tracked {
  first_name: string;
  middle_name: string | null;
  last_name: string;
  /** E.164 digits without "+", e.g. "254712345521". */
  phone_number: string | null;
  /** Lower case. */
  email: string | null;
  /** `NATIONAL_ID`, `PASSPORT`, …; null for staff who never gave one. */
  id_type?: string | null;
  /** Upper case, no spaces. */
  id_number?: string | null;
}

export interface UserAccount extends Tracked {
  /** `STAFF` for portal users; merchants' users are `ORGANISATION_USER`. */
  user_type: string;
  person_id: number;
  /** Lower case. */
  username: string;
  password_change_required: boolean;
  /** `PENDING`, `ACTIVE` or `SUSPENDED`. */
  status: string;
  status_description: string | null;
}

export interface Role extends Tracked {
  code: string;
  name: string;
  description: string | null;
  /** Derived by the BFF (contract → Open questions): `STAFF` or `MERCHANT`. */
  audience: "STAFF" | "MERCHANT";
  /** A platform role from the spec (true) or one an administrator created (false). */
  is_system: boolean;
}

export interface Permission extends Tracked {
  code: string;
  name: string;
  description: string | null;
}

export interface RolePermission extends Tracked {
  role_id: number;
  permission_id: number;
}

export interface RoleAssignment extends Tracked {
  role_id: number;
  /** Exactly one of the user and the API client is set. */
  user_account_id: number | null;
  api_client_id?: number | null;
  /** Merchant roles: the merchant they apply at (decided 2026-11-12); null for staff roles. */
  organisation_id?: number | null;
}

export interface UserChannelAccess extends Tracked {
  user_account_id: number;
  /** `BACK_OFFICE`, `MERCHANT_PORTAL`, … */
  channel: string;
  /** `ACTIVE` or `BLOCKED`. */
  status: string;
  status_description: string | null;
}

/** A merchant, as identity holds it. */
export interface Organisation extends Tracked {
  legal_name: string;
  trading_name: string;
  organisation_type: string;
  registration_number: string | null;
  tax_number: string | null;
  /** Lower case. */
  email: string | null;
  /** E.164 digits without "+". */
  phone_number: string | null;
  website: string | null;
  country_code: string;
  /** `PENDING` until KYB approval makes it `ACTIVE`. */
  status: string;
  status_description: string | null;
}

export interface OrganisationAddress extends Tracked {
  organisation_id: number;
  /** `REGISTERED`, `OPERATING` or `POSTAL`; one of each at most. */
  address_type: string;
  address_line1: string;
  address_line2: string | null;
  city: string;
  region: string | null;
  postal_code: string | null;
  country_code: string;
}

export interface OrganisationPerson extends Tracked {
  organisation_id: number;
  person_id: number;
  /** `DIRECTOR`, `BENEFICIAL_OWNER`, `SIGNATORY` or `CONTACT`. */
  relationship: string;
  position_title: string | null;
}

/**
 * `organisation_product`: the merchant's `psp` row carries KYB (`PENDING`, `ACTIVE`, `REJECTED`);
 * `PSP_COLLECTION` and `PSP_PAYOUT` rows are its features (`ACTIVE`, `SUSPENDED`).
 */
export interface OrganisationProduct extends Tracked {
  organisation_id: number;
  product_code: "psp" | "PSP_COLLECTION" | "PSP_PAYOUT";
  product_role: string;
  status: string;
  status_description: string | null;
  /** Feature rows: when the owning service has the merchant (its `identity_synced_at`). */
  synced_at: string | null;
}

/** `identity.organisation_user`: a merchant's user (spec ONB-09). */
export interface OrganisationUser extends Tracked {
  organisation_id: number;
  user_account_id: number;
  job_title: string | null;
  /** `INVITED`, `ACTIVE` or `SUSPENDED`. */
  status: string;
  status_description: string | null;
}

/** `identity.api_client` for a merchant (`client_type = 'THIRD_PARTY'`, spec ONB-10). */
export interface ApiClientRow extends Tracked {
  client_type: string;
  organisation_id: number;
  name: string;
  /** `SANDBOX` or `LIVE`. */
  environment: string;
  client_id: string;
  /** Stand-ins for the argon2id hashes; never returned. */
  client_secret_hash: string;
  previous_secret_hash: string | null;
  previous_secret_expires_at: string | null;
  allowed_ips: string[];
  access_token_ttl_seconds: number;
  last_used_at: string | null;
  /** `ACTIVE`, `SUSPENDED` or `REVOKED`. */
  status: string;
  status_description: string | null;
}

/** `psp_collection.merchant`: the collection-owned settings (copied identity fields are joined in). */
export interface CollectionMerchant {
  organisation_id: number;
  merchant_code: string | null;
  industry_mcc: string | null;
  collection_webhook_url: string | null;
  created_at: string;
  updated_at: string;
}

/** `psp_collection.collection_account`: a shared paybill, with its provider's name. */
export interface CollectionAccount {
  id: number;
  /** `payment_provider.code`, e.g. SAFKE or AIRTELKE. */
  provider_code: string;
  provider: string;
  account_type: string;
  shortcode: string;
  name: string;
  currency: string;
  /** `ACTIVE` or `DISABLED`. */
  status: string;
  status_description: string | null;
  /** `sequence_counter.code_length` for this paybill's references; null if none issued yet. */
  reference_code_length: number | null;
  updated_at: string;
}

/** `psp_collection.payment_provider`. Credentials and endpoints live in configuration, not here. */
export interface PaymentProviderRow {
  id: number;
  code: string;
  name: string;
  provider_type: string;
  country_code: string;
  /** `ACTIVE` or `DISABLED`. */
  status: string;
  status_description: string | null;
  updated_at: string;
}

/** `psp_collection.merchant_service`. Amounts are whole-unit strings. */
export interface MerchantService extends Tracked {
  organisation_id: number;
  service_code: string;
  currency: string;
  is_default: boolean;
  notify_customer: boolean;
  allows_reversal: boolean;
  allows_partial_payment: boolean;
  allows_overpayment: boolean;
  min_amount: string;
  max_amount: string;
  /** `ACTIVE` or `DISABLED`. */
  status: string;
  status_description: string | null;
}

/** `psp_collection.merchant_collection_account`: a paybill linked to the merchant. */
export interface MerchantCollectionAccount extends Tracked {
  organisation_id: number;
  collection_account_id: number;
  accept_merchant_prefix: boolean;
  accept_generated_ref: boolean;
  status: string;
  status_description: string | null;
}

/** A fee plan of the collection or payout service (`fee_plan` in each). */
export interface FeePlanRow {
  id: number;
  service: "COLLECTION" | "PAYOUT";
  code: string;
  name: string;
  currency: string;
  rounding_mode?: "HALF_UP" | "UP" | "DOWN";
  status: string;
  status_description: string | null;
  created_at: string;
  updated_at: string;
}

/** `fee_plan_tier`: one band of a plan. Money as whole-unit strings; null max = no upper end. */
export interface FeePlanTierRow {
  id: number;
  fee_plan_id: number;
  min_amount: string;
  max_amount: string | null;
  fixed_fee: string;
  percent_bps: number;
  min_fee: string;
  max_fee: string | null;
}

/** A fee plan window: `merchant_service_fee_plan` (collection) or `merchant_fee_plan` (payout). */
export interface FeePlanWindow extends Tracked {
  service: "COLLECTION" | "PAYOUT";
  organisation_id: number;
  /** Collection: the service the plan applies to. */
  merchant_service_id: number | null;
  /** Payout: the destination type, or null for all. */
  destination_type: string | null;
  fee_plan_id: number;
  /** Collection only. */
  fee_paid_by_customer: boolean;
  effective_from: string;
  effective_to: string | null;
}

/** `psp_payout.merchant`: the payout-owned settings. Amounts are whole-unit strings. */
export interface PayoutMerchant {
  merchant_id: number;
  payouts_enabled: boolean;
  /** Staff- and platform-made payouts skip the staff approval queue (PAY-02, decided 2026-11-12). */
  auto_approve_staff_payouts: boolean;
  approval_required: boolean;
  approval_threshold: string | null;
  per_payout_limit: string;
  daily_limit: string;
  payout_webhook_url: string | null;
  webhook_retry_policy_id: number;
  created_at: string;
  updated_at: string;
}

/** `psp_payout.webhook_retry_policy`. */
export interface WebhookRetryPolicy {
  id: number;
  policy_code: string;
  max_attempts: number;
  status: string;
}

/** `psp_payout.beneficiary`, as far as onboarding uses it (the settlement account, ONB-08). */
export interface BeneficiaryRow {
  id: number;
  public_id: string;
  merchant_id: number;
  destination_type: string;
  country_code: string;
  display_name: string;
  /** Stand-in for the `*_hmac`/`*_enc` columns, to match duplicates; never returned. */
  destination: string;
  destination_masked: string;
  bank_code: string | null;
  mobile_provider: string | null;
  /** Till or paybill: the business shortcode, and the paybill's account reference. */
  business_shortcode: string | null;
  business_account_ref: string | null;
  verified_name: string | null;
  /** `UNVERIFIED`, `VERIFIED`, `NAME_MISMATCH` or `FAILED`. */
  verification_status: string;
  verified_at: string | null;
  is_settlement_account: boolean;
  /** `ACTIVE` or `DISABLED`. */
  status: string;
  /** Why it was disabled, when it was (PAY-06). */
  status_description: string | null;
  created_by_principal_type: PrincipalType | null;
  created_by_principal_id: number | null;
  created_at: string;
  updated_at: string;
}

/** `psp_payout.name_enquiry`. */
export interface NameEnquiryRow {
  id: number;
  beneficiary_id: number;
  provider: string;
  returned_name: string | null;
  match_score: number | null;
  /** `MATCH`, `PARTIAL_MATCH`, `NO_MATCH`, `ACCOUNT_NOT_FOUND` or `ERROR`. */
  result: string;
  requested_at: string;
}

export interface KycDocument extends Tracked {
  organisation_id: number;
  /** Set when the document belongs to one of the merchant's people. */
  person_id: number | null;
  document_type: string;
  document_number: string | null;
  /** Where the file lives; in the mock, a key into `MockStore.files`. */
  file_url: string;
  mime_type: string;
  file_size_bytes: number;
  reviewed_at: string | null;
  /** `UPLOADED`, `ACCEPTED` or `REJECTED`. */
  status: string;
  status_description: string | null;
}

export interface KycCheck extends Tracked {
  /** Exactly one of the three subjects is set. */
  kyc_document_id: number | null;
  person_id: number | null;
  organisation_id: number | null;
  /** The provider asked, or `MANUAL`. */
  provider: string;
  /** `PASS`, `FAIL`, `REVIEW` or `ERROR`. */
  result: string;
  /** The merchant the check was run for (the subject may be a person or document). */
  merchant_id: number;
}

export interface AuditLog {
  id: number;
  user_account_id: number | null;
  api_client_id: number | null;
  organisation_id: number | null;
  channel: string | null;
  action: string;
  entity_type: string | null;
  entity_id: number | null;
  /** Masked before storing: no raw phone or ID number, no secret. */
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

/**
 * `psp_collection` rows (contract → Collections). `organisation_id` stands for the collection
 * merchant: the contract's `merchant_id` is the identity organisation the portal links to.
 * Amounts are whole-unit strings; payer numbers exist here only as search stand-ins.
 */

/** `psp_collection.payment_reference`. */
export interface PaymentReferenceRow {
  id: number;
  reference_code: string;
  collection_account_id: number;
  organisation_id: number;
  merchant_service_id: number;
  merchant_bill_ref: string | null;
  /** `EXACT`, `MINIMUM` or `ANY`. */
  amount_rule: string;
  expected_amount: string | null;
  single_use: boolean;
  expires_at: string | null;
  consumed_at: string | null;
  status: string;
  status_description: string | null;
  created_at: string;
}

/** `psp_collection.payment_request`. */
export interface PaymentRequestRow {
  id: number;
  public_id: string;
  organisation_id: number;
  merchant_service_id: number;
  merchant_transaction_id: string;
  requested_by: { type: "USER" | "API_CLIENT"; name: string };
  collection_account_id: number;
  payment_reference_id: number | null;
  /** Search stand-in for `payer_msisdn_hmac`; never returned. */
  payer_msisdn: string;
  payer_msisdn_masked: string;
  amount: string;
  fee_amount: string;
  /** The fee's split, from the collection service: the provider's charge and the PSP's commission. */
  provider_charge: string;
  psp_commission: string;
  fee_paid_by_customer: boolean;
  currency: string;
  payment_mode: string;
  description: string | null;
  expires_at: string | null;
  fallback_message_ref: string | null;
  status: string;
  status_description: string | null;
  created_at: string;
}

/** `psp_collection.push_attempt`. */
export interface PushAttemptRow {
  id: number;
  payment_request_id: number;
  attempt_no: number;
  amount: string;
  provider_request_id: string | null;
  provider_result_code: string | null;
  sent_at: string | null;
  next_status_check_at: string | null;
  status: string;
  status_description: string | null;
}

/** `psp_collection.push_attempt_event`. */
export interface PushAttemptEventRow {
  id: number;
  push_attempt_id: number;
  from_status: string | null;
  to_status: string;
  source: string;
  provider_result_code: string | null;
  detail: Record<string, unknown> | null;
  actor: string | null;
  created_at: string;
}

/** `psp_collection.provider_c2b_message`: never edited or deleted. */
export interface ProviderC2bMessageRow {
  id: number;
  collection_account_id: number;
  stage: string;
  provider_transaction_id: string;
  raw_amount: string;
  currency: string;
  bill_ref_raw: string | null;
  /** Shown in full on paybill messages (decided 2026-11-12); null when the provider sent none. */
  payer_msisdn: string | null;
  payer_msisdn_masked: string | null;
  provider_time: string | null;
  raw_payload: Record<string, unknown>;
  match_method: string;
  matched_service_id: number | null;
  matched_reference_id: number | null;
  decision: string;
  reason_code: string | null;
  created_at: string;
}

/** `psp_collection.received_payment`. */
export interface ReceivedPaymentRow {
  id: number;
  public_id: string;
  /** Exactly one of the push attempt and the C2B message is the source. */
  push_attempt_id: number | null;
  provider_c2b_message_id: number | null;
  collection_account_id: number;
  provider_transaction_id: string;
  /** Null while the payment sits in suspense. */
  organisation_id: number | null;
  merchant_service_id: number | null;
  allocation_method: string | null;
  merchant_bill_ref: string | null;
  /** Search stand-in for the payer's number; never returned. */
  payer_msisdn: string;
  payer_msisdn_masked: string;
  amount: string;
  fee_amount: string;
  currency: string;
  status: string;
  status_description: string | null;
  received_at: string;
  allocated_at: string | null;
  ledger_entry_id: number | null;
  ledger_posted_at: string | null;
}

/** `psp_collection.merchant_webhook`, with its attempts' count. */
export interface MerchantWebhookRow {
  id: number;
  organisation_id: number;
  event_type: string;
  idempotency_key: string;
  received_payment_id: number | null;
  payment_request_id: number | null;
  payload: Record<string, unknown>;
  next_attempt_at: string | null;
  status: string;
  status_description: string | null;
  attempt_count: number;
  created_at: string;
  updated_at: string;
}

/** `psp_collection.merchant_webhook_attempt`: one delivery try and the merchant's answer. */
export interface MerchantWebhookAttemptRow {
  id: number;
  merchant_webhook_id: number;
  attempt_no: number;
  http_status: number | null;
  response_ms: number | null;
  error_message: string | null;
  created_at: string;
}

/** `psp_collection.outbox_event`: events the collection service still has to publish. */
export interface OutboxEventRow {
  id: number;
  event_type: string;
  aggregate_type: string;
  aggregate_id: number;
  /** `PENDING`, `PUBLISHED` or `FAILED`. */
  status: string;
  status_description: string | null;
  created_at: string;
}

/** `psp_collection.suspense_case` (COL-04). Exactly one of the payment and the message is set. */
export interface SuspenseCaseRow {
  id: number;
  received_payment_id: number | null;
  provider_c2b_message_id: number | null;
  reason_code: string;
  /** Who took the case (the BFF joins in the name). */
  taken_by: number | null;
  resolution: string | null;
  resolved_by: number | null;
  resolved_at: string | null;
  refund_payout_reference: string | null;
  status: string;
  status_description: string | null;
  /** From collection configuration; the portal never computes it (decided 2026-11-12). */
  sla_deadline_at: string;
  created_at: string;
  updated_at: string;
}

/** Who asked for a payout, approved it or made a batch (`*_principal_type` + id). */
export type PrincipalType = "ORGANISATION_USER" | "ORGANISATION_APP" | "PLATFORM_STAFF";

/** `psp_payout.payment_provider` (payout's own provider table). */
export interface PayoutProviderRow {
  id: number;
  provider_code: string;
  name: string;
  provider_type: string;
  country_code: string;
  max_unknown_age_seconds: number;
  status: string;
}

/** `psp_payout.bank`. */
export interface BankRow {
  id: number;
  country_code: string;
  bank_code: string;
  name: string;
  account_number_pattern: string | null;
  pesalink_enabled: boolean;
  eft_enabled: boolean;
  status: string;
}

/** `psp_payout.payout_account`: the platform's funded accounts money is sent from. */
export interface PayoutAccountRow {
  id: number;
  payment_provider_id: number;
  account_type: string;
  identifier: string;
  name: string;
  currency: string;
  low_balance_threshold: string;
  status: string;
}

/** `psp_payout.payout_account_balance`: provider-reported funding-account history. */
export interface PayoutAccountBalanceRow {
  id: number;
  payout_account_id: number;
  available_balance: string;
  source: string;
  reported_at: string;
}

/** `psp_payout.payout_route`. */
export interface PayoutRouteRow {
  id: number;
  country_code: string;
  destination_type: string;
  rail: string;
  destination_provider_id: number | null;
  payout_account_id: number;
  min_amount: string;
  max_amount: string;
  priority: number;
  active: boolean;
}

/** `psp_payout.payout_batch`. */
export interface PayoutBatchRow {
  id: number;
  public_id: string;
  organisation_id: number;
  client_batch_reference: string;
  source: string;
  file_name: string | null;
  /** Hex; the same file can't be uploaded twice for a merchant (`uq_batch_file`). */
  file_sha256: string | null;
  currency: string;
  item_count: number;
  total_amount: string;
  status: string;
  created_by_principal_type: PrincipalType;
  created_by_principal_id: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  /** The BFF's validation of the file's rows (contract → Bulk payout files). */
  validation_errors: { row: number; field: string; code: string; message: string }[];
  /** VALIDATION when the file had invalid rows, APPROVER when a checker rejected it. */
  rejected_by: "VALIDATION" | "APPROVER" | null;
}

/** `psp_payout.payout`: the destination is a snapshot of what was actually paid. */
export interface PayoutRow {
  id: number;
  public_id: string;
  organisation_id: number;
  client_reference: string;
  payout_batch_id: number | null;
  purpose: string;
  origin_system: string;
  origin_reference: string | null;
  /** The saved beneficiary paid, or null for a one-off destination. */
  beneficiary_id: number | null;
  destination_type: string;
  country_code: string;
  recipient_name: string;
  /** Search stand-in for the destination HMAC; never returned. */
  msisdn: string | null;
  destination_masked: string;
  destination_provider_id: number | null;
  bank_id: number | null;
  currency: string;
  amount: string;
  fee_amount: string;
  narration: string | null;
  payout_route_id: number | null;
  status: string;
  failure_code: string | null;
  failure_detail: string | null;
  requested_by_principal_type: PrincipalType | null;
  requested_by_principal_id: number | null;
  scheduled_for: string | null;
  funds_reserved_at: string | null;
  submitted_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** `psp_payout.payout_attempt`: one submission to a provider. */
export interface PayoutAttemptRow {
  id: number;
  payout_id: number;
  attempt_no: number;
  payout_route_id: number;
  payout_account_id: number;
  payment_provider_id: number;
  rail: string;
  amount: string;
  status: string;
  request_id: string;
  provider_transaction_id: string | null;
  provider_result_code: string | null;
  provider_result_desc: string | null;
  failure_is_final: boolean | null;
  recipient_name_returned: string | null;
  provider_fee: string | null;
  status_check_count: number;
  submitted_at: string | null;
  completed_at: string | null;
  created_at: string;
}

/** `psp_payout.payout_attempt_event`. */
export interface PayoutAttemptEventRow {
  id: number;
  payout_attempt_id: number;
  from_status: string | null;
  to_status: string;
  source: string;
  provider_result_code: string | null;
  detail: Record<string, unknown> | null;
  actor: string | null;
  created_at: string;
}

/** `psp_payout.provider_payout_message`: raw results as the provider sent them. */
export interface ProviderPayoutMessageRow {
  id: number;
  payment_provider_id: number;
  message_type: string;
  provider_message_id: string;
  raw_payload: unknown;
  payout_attempt_id: number | null;
  received_at: string;
  processed_at: string | null;
}

/** `psp_payout.payout_approval`. */
export interface PayoutApprovalRow {
  id: number;
  payout_id: number | null;
  payout_batch_id: number | null;
  maker_principal_id: number | null;
  approver_principal_id: number;
  approver_principal_type: "ORGANISATION_USER" | "PLATFORM_STAFF";
  decision: string;
  comment: string | null;
  decided_at: string;
}

/** `psp_payout.payout_screening`. */
export interface PayoutScreeningRow {
  id: number;
  payout_id: number;
  screening_type: string;
  vendor: string;
  vendor_reference: string | null;
  result: string;
  reviewed_by_principal_id: number | null;
  review_outcome: string | null;
  checked_at: string;
}

/** `psp_ledger.ledger_hold`: `payout:<payout_id>` holds amount + fee until the payout ends. */
export interface LedgerHoldRow {
  id: number;
  hold_reference: string;
  organisation_id: number;
  currency: string;
  amount: string;
  status: string;
  created_at: string;
  closed_at: string | null;
  /** Ops are alerted when a hold outlives this; null or absent for none. */
  expires_at?: string | null;
}

/** `psp_payout.merchant_webhook`. */
export interface PayoutWebhookRow {
  id: number;
  organisation_id: number;
  event_type: string;
  idempotency_key: string;
  payout_id: number | null;
  payout_batch_id: number | null;
  /** Safe mock payload; the BFF masks or omits every destination/number field. */
  payload: Record<string, unknown>;
  status: string;
  attempt_count: number;
  next_attempt_at: string | null;
  delivered_at: string | null;
  created_at: string;
  /** Opaque BFF token; not a payout-schema column. */
  version: string;
}

/** `psp_payout.merchant_webhook_attempt`. */
export interface PayoutWebhookAttemptRow {
  id: number;
  webhook_id: number;
  attempt_no: number;
  http_status: number | null;
  response_ms: number | null;
  error_message: string | null;
  attempted_at: string;
}

/** `psp_ledger.ledger_account`: `balance` on the normal side, maintained as entries post. */
export interface LedgerAccountRow {
  id: number;
  account_type: string;
  owner_type: "MERCHANT" | "COLLECTION_ACCOUNT" | "PAYOUT_ACCOUNT" | "PLATFORM";
  owner_id: number | null;
  currency: string;
  name: string;
  balance: string;
  allow_negative: boolean;
  version: number;
  status: "ACTIVE" | "FROZEN" | "CLOSED";
  created_at: string;
  updated_at: string;
}

/** `psp_ledger.ledger_entry`. */
export interface LedgerEntryRow {
  ledger_entry_id: number;
  entry_type: string;
  source_system: "COLLECTION" | "PAYOUT" | "LEDGER" | "OPS";
  source_reference: string;
  idempotency_key: string;
  description: string;
  /** `total_amount`: the sum of debits (= the sum of credits). */
  amount: string;
  currency: string;
  effective_date: string;
  /** A service name, or `staff:<user id>` for an ops user. */
  created_by: string;
  reverses_entry_id: number | null;
  created_at: string;
}

/** `psp_ledger.ledger_entry_line`: one side of an entry on one account. */
export interface LedgerEntryLineRow {
  id: number;
  ledger_entry_id: number;
  ledger_account_id: number;
  debit: string;
  credit: string;
  balance_after: string;
}

/**
 * A FIN-06 adjustment waiting for, or past, its second person (BFF-owned, contract → Adjustments
 * and reversals). Only approval posts the ledger entry.
 */
export interface LedgerAdjustmentRow {
  id: number;
  status: "PENDING_APPROVAL" | "POSTED" | "REJECTED";
  currency: string;
  description: string;
  source_reference: string;
  /** In the order sent; each line has one side, the other "0". */
  lines: { ledger_account_id: number; debit: string; credit: string }[];
  requested_by: number;
  decided_by: number | null;
  decided_at: string | null;
  decision_reason: string | null;
  ledger_entry_id: number | null;
  created_at: string;
  updated_at: string;
}

<<<<<<< HEAD
/**
 * A FIN-07 sweep from a paybill to the payout float (BFF-owned, contract → Float funding and
 * sweeps). Its two ledger entries share `source_reference` `float_sweep:<id>`.
 */
export interface FloatSweepRow {
  id: number;
  status: "IN_TRANSIT" | "COMPLETED";
  currency: string;
  amount: string;
  reference: string;
  description: string;
  clearing_account_id: number;
  start_entry_id: number;
  started_by: number;
  started_at: string;
  float_account_id: number | null;
  landed_amount: string | null;
  completion_entry_id: number | null;
  completed_by: number | null;
  completed_at: string | null;
}

=======
>>>>>>> feature/04-finance-adjustments
export interface MockTables {
  person: Person[];
  user_account: UserAccount[];
  role: Role[];
  permission: Permission[];
  role_permission: RolePermission[];
  role_assignment: RoleAssignment[];
  user_channel_access: UserChannelAccess[];
  organisation: Organisation[];
  organisation_address: OrganisationAddress[];
  organisation_person: OrganisationPerson[];
  organisation_product: OrganisationProduct[];
  kyc_document: KycDocument[];
  kyc_check: KycCheck[];
  organisation_user: OrganisationUser[];
  api_client: ApiClientRow[];
  collection_merchant: CollectionMerchant[];
  collection_account: CollectionAccount[];
  payment_provider: PaymentProviderRow[];
  merchant_service: MerchantService[];
  merchant_collection_account: MerchantCollectionAccount[];
  fee_plan: FeePlanRow[];
  fee_plan_tier: FeePlanTierRow[];
  fee_plan_window: FeePlanWindow[];
  payout_merchant: PayoutMerchant[];
  webhook_retry_policy: WebhookRetryPolicy[];
  beneficiary: BeneficiaryRow[];
  name_enquiry: NameEnquiryRow[];
  audit_log: AuditLog[];
  payment_reference: PaymentReferenceRow[];
  payment_request: PaymentRequestRow[];
  received_payment: ReceivedPaymentRow[];
  push_attempt: PushAttemptRow[];
  push_attempt_event: PushAttemptEventRow[];
  provider_c2b_message: ProviderC2bMessageRow[];
  merchant_webhook: MerchantWebhookRow[];
  merchant_webhook_attempt: MerchantWebhookAttemptRow[];
  suspense_case: SuspenseCaseRow[];
  outbox_event: OutboxEventRow[];
  payout: PayoutRow[];
  payout_provider: PayoutProviderRow[];
  bank: BankRow[];
  payout_account: PayoutAccountRow[];
  payout_account_balance: PayoutAccountBalanceRow[];
  payout_route: PayoutRouteRow[];
  payout_batch: PayoutBatchRow[];
  payout_attempt: PayoutAttemptRow[];
  payout_attempt_event: PayoutAttemptEventRow[];
  provider_payout_message: ProviderPayoutMessageRow[];
  payout_approval: PayoutApprovalRow[];
  payout_screening: PayoutScreeningRow[];
  ledger_hold: LedgerHoldRow[];
  payout_webhook: PayoutWebhookRow[];
  payout_webhook_attempt: PayoutWebhookAttemptRow[];
  ledger_entry: LedgerEntryRow[];
  ledger_account: LedgerAccountRow[];
  ledger_entry_line: LedgerEntryLineRow[];
  ledger_adjustment: LedgerAdjustmentRow[];
<<<<<<< HEAD
  float_sweep: FloatSweepRow[];
=======
>>>>>>> feature/04-finance-adjustments
}

/** A password that passed and is waiting for its one-time code. */
export interface MockLoginChallenge {
  userId: number;
  expiresAt: number;
  wrongCodes: number;
}
/** An issued access token. */
export interface MockAccessToken {
  userId: number;
  expiresAt: number;
}
/** A refresh token; once rotated it points at the pair that replaced it. */
export interface MockRefreshToken {
  userId: number;
  /** Fixed at sign-in: rotation never extends the session past it. */
  expiresAt: number;
  rotated?: { at: number; successor: MockTokenPair };
}
/** What sign-in and refresh return, as the API writes it. */
export interface MockTokenPair {
  token: string;
  expireAt: string;
  refreshToken: string;
  refreshExpireAt: string;
}
/** A write already applied under an idempotency key, and the reply it got. */
export interface MockIdempotentWrite {
  userId: number;
  body: string;
  response: unknown;
  at: number;
}

export interface MockPayoutBalanceQuery {
  request_id: string;
  requested_at: string;
  requested_by: number;
}

export type MockStore = MockTables & {
  sessions: Map<string, MockAccessToken>;
  refreshTokens: Map<string, MockRefreshToken>;
  loginChallenges: Map<string, MockLoginChallenge>;
  resetChallenges: Map<
    string,
    {
      userId: number | null;
      code: string;
      expiresAt: number;
      verifiedAt: number | null;
      wrongCodes: number;
    }
  >;
  /** Failed password attempts per account; `lockedUntil` is 0 while unlocked. */
  failedLogins: Map<string, { count: number; lockedUntil: number }>;
  /** Passwords changed through a reset; everyone else keeps the shared mock password. */
  passwords: Map<number, string>;
  passwordHistory: Map<number, string[]>;
  /** Writes by `Idempotency-Key`, for replays (contract → Idempotency). */
  idempotency: Map<string, MockIdempotentWrite>;
  /** BFF-issued optimistic-concurrency versions; not columns on `payout_account`. */
  payoutAccountVersions: Map<number, number>;
  /** BFF-issued optimistic-concurrency versions; not columns on the payout routing tables. */
  payoutProviderVersions: Map<number, number>;
  payoutRouteVersions: Map<number, number>;
  /** Provider queries remain pending until the mock receives a report. */
  pendingPayoutBalanceQueries: Map<number, MockPayoutBalanceQuery>;
  /** Uploaded document files by `file_url` (the object store, in the mock). */
  files: Map<string, { mimeType: string; contentBase64: string }>;
};
