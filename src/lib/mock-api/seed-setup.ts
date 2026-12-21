import type { MockTables } from "@/types/db";
import { eatDayToUtcRange } from "../time";
import { addBeneficiarySeed } from "./seed-payouts";

// Collection and payout setup, merchant users and API clients for the seeded merchants (spec
// ONB-07 to ONB-10). Every name, number and URL is invented. Merchants (seed-merchants.ts):
// 1 Acme and 2 Baraka live on both features, 3 Jua Kali collection without a paybill
// (configuring), 4 Mama Mboga payout only, 5 Pwani collection only.

const OFFICER = 3;
/** Merchant users' accounts start here, clear of the demo staff. */
const MERCHANT_USER_IDS = 40;

const at = (day: string) => `${day}T09:00:00.000Z`;
const tracked = (id: number, created: string) => ({
  id,
  is_deleted: false,
  created_at: created,
  updated_at: created,
});

export const PAYMENT_PROVIDERS: MockTables["payment_provider"] = [
  {
    id: 1,
    code: "SAFKE",
    name: "Safaricom M-Pesa",
    provider_type: "MOBILE_MONEY",
    country_code: "KE",
    status: "ACTIVE",
    status_description: null,
    updated_at: "2026-03-01T09:00:00.000Z",
  },
  {
    id: 2,
    code: "AIRTELKE",
    name: "Airtel Money",
    provider_type: "MOBILE_MONEY",
    country_code: "KE",
    status: "ACTIVE",
    status_description: null,
    updated_at: "2026-03-01T09:00:00.000Z",
  },
];

export const COLLECTION_ACCOUNTS: MockTables["collection_account"] = [
  {
    id: 1,
    provider_code: "SAFKE",
    provider: "Safaricom M-Pesa",
    account_type: "PAYBILL",
    shortcode: "400200",
    name: "Stride Pay Collections",
    currency: "KES",
    status: "ACTIVE",
    status_description: null,
    reference_code_length: 9,
    updated_at: "2026-03-01T09:00:00.000Z",
  },
  {
    id: 2,
    provider_code: "SAFKE",
    provider: "Safaricom M-Pesa",
    account_type: "PAYBILL",
    shortcode: "400300",
    name: "Stride Pay Utilities",
    currency: "KES",
    status: "ACTIVE",
    status_description: null,
    reference_code_length: 10,
    updated_at: "2026-03-01T09:00:00.000Z",
  },
  {
    id: 3,
    provider_code: "SAFKE",
    provider: "Safaricom M-Pesa",
    account_type: "PAYBILL",
    shortcode: "400900",
    name: "Stride Pay Legacy",
    currency: "KES",
    status: "DISABLED",
    status_description: "Retired paybill",
    reference_code_length: null,
    updated_at: "2026-03-01T09:00:00.000Z",
  },
  {
    id: 4,
    provider_code: "AIRTELKE",
    provider: "Airtel Money",
    account_type: "PAYBILL",
    shortcode: "500100",
    name: "Stride Pay Airtel",
    currency: "KES",
    status: "ACTIVE",
    status_description: null,
    reference_code_length: null,
    updated_at: "2026-03-01T09:00:00.000Z",
  },
];

const band = (
  id: number,
  plan: number,
  min: string,
  max: string | null,
  fixed: string,
  bps: number,
  minFee: string,
  maxFee: string | null
): MockTables["fee_plan_tier"][number] => ({
  id,
  fee_plan_id: plan,
  min_amount: min,
  max_amount: max,
  fixed_fee: fixed,
  percent_bps: bps,
  min_fee: minFee,
  max_fee: maxFee,
});

/** Collection bands and payout plans' bands (standard KES, bank KES, standard UGX). */
export const FEE_PLAN_TIERS: MockTables["fee_plan_tier"] = [
  band(1, 1, "1", null, "0", 150, "5", "200"),
  band(2, 2, "1", "1000", "0", 0, "0", null),
  band(3, 2, "1001", "10000", "10", 100, "10", "50"),
  band(4, 3, "1", null, "0", 200, "500", "20000"),
  band(5, 4, "1", null, "0", 150, "5", "200"),
  band(6, 5, "1", null, "0", 250, "10", "500"),
  band(7, 6, "1", null, "0", 200, "500", "20000"),
];

export const FEE_PLANS: MockTables["fee_plan"] = [
  {
    id: 1,
    service: "COLLECTION",
    code: "COL-STD-KES",
    name: "Standard collection (KES)",
    currency: "KES",
    status: "ACTIVE",
    status_description: null,
    created_at: "2026-03-01T09:00:00.000Z",
    updated_at: "2026-03-01T09:00:00.000Z",
  },
  {
    id: 2,
    service: "COLLECTION",
    code: "COL-LOW-KES",
    name: "Low-value collection (KES)",
    currency: "KES",
    status: "ACTIVE",
    status_description: null,
    created_at: "2026-03-01T09:00:00.000Z",
    updated_at: "2026-03-01T09:00:00.000Z",
  },
  {
    id: 3,
    service: "COLLECTION",
    code: "COL-STD-UGX",
    name: "Standard collection (UGX)",
    currency: "UGX",
    status: "ACTIVE",
    status_description: null,
    created_at: "2026-03-01T09:00:00.000Z",
    updated_at: "2026-03-01T09:00:00.000Z",
  },
  {
    id: 4,
    service: "PAYOUT",
    code: "PAY-STD-KES",
    name: "Standard payout (KES)",
    currency: "KES",
    rounding_mode: "HALF_UP",
    status: "ACTIVE",
    status_description: null,
    created_at: "2026-03-01T09:00:00.000Z",
    updated_at: "2026-03-01T09:00:00.000Z",
  },
  {
    id: 5,
    service: "PAYOUT",
    code: "PAY-BANK-KES",
    name: "Bank payouts (KES)",
    currency: "KES",
    rounding_mode: "UP",
    status: "ACTIVE",
    status_description: null,
    created_at: "2026-03-01T09:00:00.000Z",
    updated_at: "2026-03-01T09:00:00.000Z",
  },
  {
    id: 6,
    service: "PAYOUT",
    code: "PAY-STD-UGX",
    name: "Standard payout (UGX)",
    currency: "UGX",
    rounding_mode: "DOWN",
    status: "ACTIVE",
    status_description: null,
    created_at: "2026-03-01T09:00:00.000Z",
    updated_at: "2026-03-01T09:00:00.000Z",
  },
];

export const RETRY_POLICIES: MockTables["webhook_retry_policy"] = [
  { id: 1, policy_code: "STANDARD", max_attempts: 8, status: "ACTIVE" },
  { id: 2, policy_code: "PATIENT", max_attempts: 15, status: "ACTIVE" },
];

/** Collection merchants: [organisation, code, MCC, webhook, service, feature day, paybill link]. */
const COLLECTION: [
  number,
  string,
  string,
  string | null,
  string,
  string,
  [number, boolean, boolean] | null,
][] = [
  [
    1,
    "ACME",
    "5411",
    "https://acme.example/hooks/collection",
    "ACME_SHOP",
    "2026-03-13",
    [1, true, true],
  ],
  [2, "BARAKA", "5251", null, "BARAKA_SALES", "2026-04-15", [1, true, false]],
  [3, "JUAKALI", "4900", null, "JUAKALI_LOANS", "2026-05-16", null],
  [
    5,
    "PWANI",
    "4900",
    "https://pwani.example/hooks",
    "PWANI_BILLS",
    "2026-07-18",
    [2, false, true],
  ],
];

/** Payout merchants: [organisation, feature day, approval threshold, approval required, webhook]. */
const PAYOUT: [number, string, string | null, boolean, string | null][] = [
  [1, "2026-03-13", "50000", true, "https://acme.example/hooks/payout"],
  [2, "2026-04-15", null, true, "https://baraka.example/hooks/payout"],
  [4, "2026-06-17", null, false, null],
];

/** Adds the setup, users and API clients to a store built from the identity and merchant seeds. */
export function addSetupSeed(tables: MockTables): void {
  tables.collection_account.push(...structuredClone(COLLECTION_ACCOUNTS));
  tables.payment_provider.push(...structuredClone(PAYMENT_PROVIDERS));
  tables.fee_plan.push(...structuredClone(FEE_PLANS));
  tables.fee_plan_tier.push(...structuredClone(FEE_PLAN_TIERS));
  tables.webhook_retry_policy.push(...RETRY_POLICIES);

  for (const [organisation, code, mcc, webhook, serviceCode, day, link] of COLLECTION) {
    const created = at(day);
    tables.collection_merchant.push({
      organisation_id: organisation,
      merchant_code: code,
      industry_mcc: mcc,
      collection_webhook_url: webhook,
      created_at: created,
      updated_at: created,
    });
    const serviceId = tables.merchant_service.length + 1;
    tables.merchant_service.push({
      ...tracked(serviceId, created),
      organisation_id: organisation,
      service_code: serviceCode,
      currency: "KES",
      is_default: true,
      notify_customer: true,
      allows_reversal: false,
      allows_partial_payment: false,
      allows_overpayment: false,
      min_amount: "10",
      max_amount: "250000",
      status: "ACTIVE",
      status_description: null,
    });
    tables.fee_plan_window.push({
      ...tracked(tables.fee_plan_window.length + 1, created),
      service: "COLLECTION",
      organisation_id: organisation,
      merchant_service_id: serviceId,
      destination_type: null,
      fee_plan_id: 1,
      fee_paid_by_customer: false,
      effective_from: eatDayToUtcRange(day).from,
      effective_to: null,
    });
    if (link)
      tables.merchant_collection_account.push({
        ...tracked(tables.merchant_collection_account.length + 1, created),
        organisation_id: organisation,
        collection_account_id: link[0],
        accept_merchant_prefix: link[1],
        accept_generated_ref: link[2],
        status: "ACTIVE",
        status_description: null,
      });
  }

  for (const [organisation, day, threshold, approval, webhook] of PAYOUT) {
    const created = at(day);
    tables.payout_merchant.push({
      merchant_id: organisation,
      payouts_enabled: true,
      auto_approve_staff_payouts: false,
      approval_required: approval,
      approval_threshold: threshold,
      per_payout_limit: "150000",
      daily_limit: "1000000",
      payout_webhook_url: webhook,
      webhook_retry_policy_id: 1,
      created_at: created,
      updated_at: created,
    });
    tables.fee_plan_window.push({
      ...tracked(tables.fee_plan_window.length + 1, created),
      service: "PAYOUT",
      organisation_id: organisation,
      merchant_service_id: null,
      destination_type: null,
      fee_plan_id: 4,
      fee_paid_by_customer: false,
      effective_from: eatDayToUtcRange(day).from,
      effective_to: null,
    });
  }

  // Settlement accounts, verified by name enquiry.
  const settlement = (
    merchant: number,
    publicId: string,
    created: string,
    account: Pick<
      MockTables["beneficiary"][number],
      "destination_type" | "display_name" | "destination" | "bank_code" | "mobile_provider"
    >,
    verifiedName: string
  ) => {
    const id = tables.beneficiary.length + 1;
    tables.beneficiary.push({
      id,
      public_id: publicId,
      merchant_id: merchant,
      country_code: "KE",
      ...account,
      destination_masked: `••••••${account.destination.slice(-4)}`,
      verified_name: verifiedName,
      verification_status: "VERIFIED",
      verified_at: created,
      business_shortcode: null,
      business_account_ref: null,
      is_settlement_account: true,
      status: "ACTIVE",
      status_description: null,
      created_by_principal_type: "PLATFORM_STAFF",
      created_by_principal_id: OFFICER,
      created_at: created,
      updated_at: created,
    });
    tables.name_enquiry.push({
      id: tables.name_enquiry.length + 1,
      beneficiary_id: id,
      provider: account.bank_code ? "PESALINK" : "SAFKE",
      returned_name: verifiedName,
      match_score: 96,
      result: "MATCH",
      requested_at: created,
    });
  };
  settlement(
    1,
    "0193a3c1-7c00-7a10-8000-000000000001",
    at("2026-03-13"),
    {
      destination_type: "BANK_ACCOUNT",
      display_name: "Acme Traders Ltd",
      destination: "1234567812",
      bank_code: "01",
      mobile_provider: null,
    },
    "ACME TRADERS LTD"
  );
  settlement(
    4,
    "0193a3c1-7c00-7a10-8000-000000000002",
    at("2026-06-17"),
    {
      destination_type: "MOBILE_MONEY",
      display_name: "Mama Mboga Fresh",
      destination: "254720100004",
      bank_code: null,
      mobile_provider: "SAFKE",
    },
    "MAMA MBOGA FRESH"
  );

  // Acme's users: its director (admin and checker) and jane.wairimu (maker). Look her up by
  // username: her id depends on where she sits in DEMO_STAFF (seed.ts).
  const JANE = tables.user_account.find((row) => row.username === "jane.wairimu")!.id;
  const role = (code: string) => tables.role.find((row) => row.code === code)!.id;
  const assign = (assignment: { user_account_id?: number; api_client_id?: number }, code: string) =>
    tables.role_assignment.push({
      ...tracked(tables.role_assignment.length + 1, at("2026-03-20")),
      role_id: role(code),
      user_account_id: assignment.user_account_id ?? null,
      api_client_id: assignment.api_client_id ?? null,
      organisation_id: 1,
    });
  const audit = (action: string, newValues: Record<string, unknown>) =>
    tables.audit_log.push({
      id: 1001 + tables.audit_log.length,
      user_account_id: OFFICER,
      api_client_id: null,
      organisation_id: 1,
      channel: "BACK_OFFICE",
      action,
      entity_type: "organisation",
      entity_id: 1,
      old_values: null,
      new_values: newValues,
      ip_address: "10.0.4.17",
      user_agent: "Mozilla/5.0 (X11; Linux x86_64)",
      created_at: at("2026-03-20"),
    });

  for (const row of tables.role_assignment)
    if (row.user_account_id === JANE) row.organisation_id = 1;
  const mwangi = MERCHANT_USER_IDS;
  tables.user_account.push({
    ...tracked(mwangi, at("2026-03-20")),
    user_type: "ORGANISATION_USER",
    person_id: 101,
    username: "mwangi.karanja@mail.example",
    password_change_required: false,
    status: "ACTIVE",
    status_description: null,
  });
  assign({ user_account_id: mwangi }, "MERCHANT_ADMIN");
  assign({ user_account_id: mwangi }, "MERCHANT_CHECKER");
  // Mwangi owns Acme as well as directing it.
  tables.organisation_person.push({
    ...tracked(tables.organisation_person.length + 1, at("2026-03-10")),
    organisation_id: 1,
    person_id: 101,
    relationship: "BENEFICIAL_OWNER",
    position_title: null,
  });
  for (const [userId, title] of [
    [mwangi, "Managing director"],
    [JANE, "Finance officer"],
  ] as const) {
    const linkId = tables.organisation_user.length + 1;
    tables.organisation_user.push({
      ...tracked(linkId, at("2026-03-20")),
      organisation_id: 1,
      user_account_id: userId,
      job_title: title,
      status: "ACTIVE",
      status_description: null,
    });
    audit("MERCHANT_USER_INVITED", { organisation_user_id: linkId, user_account_id: userId });
  }

  // Acme's API clients: its ERP (live, used yesterday) and a sandbox key never used.
  tables.api_client.push(
    {
      ...tracked(1, at("2026-03-20")),
      updated_at: at("2026-03-20"),
      client_type: "THIRD_PARTY",
      organisation_id: 1,
      name: "Acme ERP",
      environment: "LIVE",
      client_key: "live_acme_8f2c41",
      client_secret_hash: "argon2id$mock$1",
      previous_secret_hash: null,
      previous_secret_expires_at: null,
      allowed_ips: ["196.201.214.0/24"],
      access_token_ttl_seconds: 3600,
      last_used_at: "2026-11-11T08:15:00.000Z",
      status: "ACTIVE",
      status_description: null,
    },
    {
      ...tracked(2, at("2026-03-20")),
      client_type: "THIRD_PARTY",
      organisation_id: 1,
      name: "Acme test",
      environment: "SANDBOX",
      client_key: "sbx_acme_3b9e07",
      client_secret_hash: "argon2id$mock$2",
      previous_secret_hash: null,
      previous_secret_expires_at: null,
      allowed_ips: [],
      access_token_ttl_seconds: 3600,
      last_used_at: null,
      status: "ACTIVE",
      status_description: null,
    }
  );
  assign({ api_client_id: 1 }, "MERCHANT_MAKER");
  assign({ api_client_id: 2 }, "MERCHANT_VIEWER");
  // Baraka's payroll integration, which sends its API payouts (seed-payouts.ts).
  tables.api_client.push({
    ...tracked(3, at("2026-04-20")),
    client_type: "THIRD_PARTY",
    organisation_id: 2,
    name: "Baraka payroll",
    environment: "LIVE",
    client_key: "live_baraka_51d0a7",
    client_secret_hash: "argon2id$mock$3",
    previous_secret_hash: null,
    previous_secret_expires_at: null,
    allowed_ips: ["41.90.64.0/24"],
    access_token_ttl_seconds: 3600,
    last_used_at: "2026-11-11T07:40:00.000Z",
    status: "ACTIVE",
    status_description: null,
  });
  assign({ api_client_id: 3 }, "MERCHANT_MAKER");
  addBeneficiarySeed(tables);
}
