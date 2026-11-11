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
  user_account_id: number;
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
  country_code: string;
  status: string;
  /** From `psp_collection.merchant.merchant_code`, once collection is set up. */
  merchant_code: string | null;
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

/** `psp_collection.payment_reference`, joined to its paybill and merchant. */
export interface PaymentReferenceRow {
  id: number;
  reference_code: string;
  paybill: string;
  organisation_id: number;
  service_name: string;
  status: string;
  created_at: string;
}

/** `psp_collection.payment_request`. */
export interface PaymentRequestRow {
  id: number;
  public_id: string;
  organisation_id: number;
  merchant_transaction_id: string;
  /** Search stand-in for `payer_msisdn_hmac`; never returned. */
  payer_msisdn: string;
  payer_msisdn_masked: string;
  amount: string;
  currency: string;
  status: string;
  created_at: string;
}

/** `psp_collection.received_payment`. */
export interface ReceivedPaymentRow {
  id: number;
  provider_transaction_id: string;
  paybill: string;
  /** Null while the payment sits in suspense. */
  organisation_id: number | null;
  payer_msisdn: string;
  payer_msisdn_masked: string;
  amount: string;
  currency: string;
  status: string;
  received_at: string;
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
  audit_log: AuditLog[];
  payment_reference: PaymentReferenceRow[];
  payment_request: PaymentRequestRow[];
  received_payment: ReceivedPaymentRow[];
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
};
