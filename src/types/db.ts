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
  verified_name: string | null;
  /** `UNVERIFIED`, `VERIFIED`, `NAME_MISMATCH` or `FAILED`. */
  verification_status: string;
  verified_at: string | null;
  is_settlement_account: boolean;
  /** `ACTIVE` or `DISABLED`. */
  status: string;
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

/** `psp_payout.payout` with its successful attempt's receipt. */
export interface PayoutRow {
  id: number;
  public_id: string;
  organisation_id: number;
  client_reference: string;
  recipient_name: string;
  /** Search stand-in for `beneficiary.msisdn_hmac`; never returned. */
  msisdn: string | null;
  destination_masked: string;
  provider_transaction_id: string | null;
  amount: string;
  currency: string;
  status: string;
  created_at: string;
}

/** `psp_ledger.ledger_entry`, summarised. */
export interface LedgerEntryRow {
  ledger_entry_id: number;
  entry_type: string;
  description: string;
  amount: string;
  currency: string;
  created_at: string;
}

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
  ledger_entry: LedgerEntryRow[];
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
  /** Uploaded document files by `file_url` (the object store, in the mock). */
  files: Map<string, { mimeType: string; contentBase64: string }>;
};
