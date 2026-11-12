import { PERMISSION_NAMES, ROLES, type PermissionCode } from "../auth/catalog";
import type { MockStore, MockTables, Person, UserAccount } from "@/types/db";
import { merchantSeed } from "./seed-merchants";
import { addSetupSeed } from "./seed-setup";

// Demo data for mock mode. Every person, merchant and number here is invented; phone numbers are
// masked wherever a route returns them. One staff account per PSP role, plus a second onboarding
// approver and a second payout approver for maker-checker, and accounts that can't sign in.

/** Every demo account's password in mock mode (README → Demo accounts). */
export const MOCK_PASSWORD = "onwards-demo";
/** The one-time sign-in code in mock mode; no SMS or email is sent. */
export const MOCK_OTP_CODE = "123456";
/** The account the sign-in page offers as its demo. */
export const MOCK_DEMO_USERNAME = "super.admin";

const SEEDED = "2026-11-02T08:00:00.000Z";
const tracked = (id: number, at = SEEDED) => ({
  id,
  is_deleted: false,
  created_at: at,
  updated_at: at,
});

interface StaffSeed {
  username: string;
  first: string;
  last: string;
  phone: string;
  roles: string[];
  status?: string;
  /** Blocks sign-in on the back office channel. */
  blocked?: string;
  userType?: string;
}

/** The demo staff, in id order (README lists them with what each shows). */
export const DEMO_STAFF: readonly StaffSeed[] = [
  {
    username: "john.doe",
    first: "John",
    last: "Doe",
    phone: "254712000101",
    roles: ["PSP_ADMIN", "PSP_AUDITOR"],
  },
  { username: "ian.mugo", first: "Ian", last: "Mugo", phone: "254712000102", roles: ["PSP_ADMIN"] },
  {
    username: "brian.otieno",
    first: "Brian",
    last: "Otieno",
    phone: "254712000103",
    roles: ["PSP_ONBOARDING_OFFICER"],
  },
  {
    username: "achieng.odera",
    first: "Achieng",
    last: "Odera",
    phone: "254712000104",
    roles: ["PSP_ONBOARDING_APPROVER"],
  },
  {
    username: "kevin.mutua",
    first: "Kevin",
    last: "Mutua",
    phone: "254712000105",
    roles: ["PSP_ONBOARDING_APPROVER"],
  },
  {
    username: "faith.njeri",
    first: "Faith",
    last: "Njeri",
    phone: "254712000106",
    roles: ["PSP_COLLECTIONS_AGENT"],
  },
  {
    username: "daniel.kiprop",
    first: "Daniel",
    last: "Kiprop",
    phone: "254712000107",
    roles: ["PSP_COLLECTIONS_SUPERVISOR"],
  },
  {
    username: "mercy.wambui",
    first: "Mercy",
    last: "Wambui",
    phone: "254712000108",
    roles: ["PSP_PAYOUT_OPERATOR"],
  },
  {
    username: "joseph.mwangi",
    first: "Joseph",
    last: "Mwangi",
    phone: "254712000109",
    roles: ["PSP_PAYOUT_APPROVER"],
  },
  {
    username: "lucy.chebet",
    first: "Lucy",
    last: "Chebet",
    phone: "254712000110",
    roles: ["PSP_PAYOUT_APPROVER"],
  },
  {
    username: "peter.omondi",
    first: "Peter",
    last: "Omondi",
    phone: "254712000111",
    roles: ["PSP_FINANCE_ANALYST"],
  },
  {
    username: "grace.akinyi",
    first: "Grace",
    last: "Akinyi",
    phone: "254712000112",
    roles: ["PSP_FINANCE_CONTROLLER"],
  },
  {
    username: "samuel.kariuki",
    first: "Samuel",
    last: "Kariuki",
    phone: "254712000113",
    roles: ["PSP_AUDITOR"],
  },
  {
    username: "nancy.atieno",
    first: "Nancy",
    last: "Atieno",
    phone: "254712000114",
    roles: ["PSP_PAYOUT_OPERATOR", "PSP_FINANCE_ANALYST"],
  },
  {
    username: "tom.ochieng",
    first: "Tom",
    last: "Ochieng",
    phone: "254712000115",
    roles: ["PSP_COLLECTIONS_AGENT"],
    status: "SUSPENDED",
  },
  {
    username: "rose.nyambura",
    first: "Rose",
    last: "Nyambura",
    phone: "254712000116",
    roles: ["PSP_FINANCE_ANALYST"],
    blocked: "Left the finance team on 31 Oct",
  },
  {
    username: "alex.kimani",
    first: "Alex",
    last: "Kimani",
    phone: "254712000117",
    roles: ["PSP_ONBOARDING_OFFICER"],
    status: "PENDING",
  },
  {
    username: "jane.wairimu",
    first: "Jane",
    last: "Wairimu",
    phone: "254712000118",
    roles: ["MERCHANT_MAKER"],
    userType: "ORGANISATION_USER",
  },
  // Mock only: every staff role, so every back-office feature can be seen while it is built.
  // Maker-checker still holds: it cannot approve work it made itself.
  {
    username: "super.admin",
    first: "Super",
    last: "Admin",
    phone: "254712000119",
    roles: ROLES.filter((role) => role.audience === "STAFF").map((role) => role.code),
  },
];

/** "254712345521" → "••••••5521": the mask the services return for phone numbers. */
export const maskMsisdn = (msisdn: string) => `••••••${msisdn.slice(-4)}`;

function identity(): Pick<
  MockTables,
  | "person"
  | "user_account"
  | "role"
  | "permission"
  | "role_permission"
  | "role_assignment"
  | "user_channel_access"
> {
  const permission = (Object.keys(PERMISSION_NAMES) as PermissionCode[]).map((code, index) => ({
    ...tracked(index + 1),
    code,
    name: PERMISSION_NAMES[code],
    description: null,
  }));
  const role = ROLES.map((definition, index) => ({
    ...tracked(index + 1),
    code: definition.code,
    name: definition.name,
    description: definition.description,
    audience: definition.audience,
  }));
  const role_permission = ROLES.flatMap((definition, index) =>
    definition.permissions.map((code) => ({
      role_id: index + 1,
      permission_id: permission.find((row) => row.code === code)!.id,
    }))
  ).map((link, index) => ({ ...tracked(index + 1), ...link }));

  const person: Person[] = [];
  const user_account: UserAccount[] = [];
  const role_assignment: MockTables["role_assignment"] = [];
  const user_channel_access: MockTables["user_channel_access"] = [];
  DEMO_STAFF.forEach((staff, index) => {
    const id = index + 1;
    person.push({
      ...tracked(id),
      first_name: staff.first,
      middle_name: null,
      last_name: staff.last,
      phone_number: staff.phone,
      email: `${staff.username}@onwards.example`,
    });
    user_account.push({
      ...tracked(id),
      user_type: staff.userType ?? "STAFF",
      person_id: id,
      username: staff.username,
      password_change_required: false,
      status: staff.status ?? "ACTIVE",
      status_description: staff.status === "SUSPENDED" ? "On extended leave" : null,
    });
    for (const code of staff.roles)
      role_assignment.push({
        ...tracked(role_assignment.length + 1),
        role_id: role.find((row) => row.code === code)!.id,
        user_account_id: id,
      });
    if (staff.blocked)
      user_channel_access.push({
        ...tracked(user_channel_access.length + 1, "2026-10-31T15:20:00.000Z"),
        user_account_id: id,
        channel: "BACK_OFFICE",
        status: "BLOCKED",
        status_description: staff.blocked,
      });
  });
  return {
    person,
    user_account,
    role,
    permission,
    role_permission,
    role_assignment,
    user_channel_access,
  };
}

/** Money and ledger rows for search: a few of each, across merchants and statuses. */
function transactions(): Pick<
  MockTables,
  "payment_reference" | "payment_request" | "received_payment" | "payout" | "ledger_entry"
> {
  const payer = "254722334455";
  return {
    // Codes pass the Damm check; 482913859 is the spec's own example.
    payment_reference: [
      {
        id: 1,
        reference_code: "482913859",
        paybill: "400200",
        organisation_id: 1,
        service_name: "Invoices",
        status: "ACTIVE",
        created_at: "2026-11-10T07:12:00.000Z",
      },
      {
        id: 2,
        reference_code: "712044963",
        paybill: "400200",
        organisation_id: 2,
        service_name: "Counter sales",
        status: "CONSUMED",
        created_at: "2026-11-09T11:40:00.000Z",
      },
      {
        id: 3,
        reference_code: "309582173",
        paybill: "400300",
        organisation_id: 3,
        service_name: "Solar instalments",
        status: "EXPIRED",
        created_at: "2026-11-01T06:00:00.000Z",
      },
      {
        id: 4,
        reference_code: "9012345677",
        paybill: "400300",
        organisation_id: 5,
        service_name: "Water bills",
        status: "ACTIVE",
        created_at: "2026-11-11T05:30:00.000Z",
      },
    ],
    payment_request: [
      {
        id: 1,
        public_id: "0193a2b4-7c1d-7e2f-9a10-3b4c5d6e7f80",
        organisation_id: 1,
        merchant_transaction_id: "INV-2026-1187",
        payer_msisdn: payer,
        payer_msisdn_masked: maskMsisdn(payer),
        amount: "12500",
        currency: "KES",
        status: "SUCCESS",
        created_at: "2026-11-10T07:12:00.000Z",
      },
      {
        id: 2,
        public_id: "0193a2b9-1e2f-7a3b-8c4d-5e6f7a8b9c01",
        organisation_id: 3,
        merchant_transaction_id: "JKS-LOAN-0091",
        payer_msisdn: "254733998877",
        payer_msisdn_masked: maskMsisdn("254733998877"),
        amount: "4800",
        currency: "KES",
        status: "TIMED_OUT",
        created_at: "2026-11-11T06:45:00.000Z",
      },
    ],
    received_payment: [
      {
        id: 8812,
        provider_transaction_id: "SJK3L9XQ2P",
        paybill: "400200",
        organisation_id: 1,
        payer_msisdn: payer,
        payer_msisdn_masked: maskMsisdn(payer),
        amount: "12500",
        currency: "KES",
        status: "ALLOCATED",
        received_at: "2026-11-10T07:13:05.000Z",
      },
      {
        id: 8813,
        provider_transaction_id: "SJK4M2RT7Q",
        paybill: "400200",
        organisation_id: null,
        payer_msisdn: "254711002233",
        payer_msisdn_masked: maskMsisdn("254711002233"),
        amount: "3000",
        currency: "KES",
        status: "SUSPENSE",
        received_at: "2026-11-11T05:02:44.000Z",
      },
    ],
    payout: [
      {
        id: 501,
        public_id: "0193a2c0-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
        organisation_id: 2,
        client_reference: "PAYROLL-NOV-014",
        recipient_name: "Otieno Wekesa",
        msisdn: payer,
        destination_masked: maskMsisdn(payer),
        provider_transaction_id: "SJL8P3ZK1D",
        amount: "25000",
        currency: "KES",
        status: "SUCCESS",
        created_at: "2026-11-10T13:00:00.000Z",
      },
      {
        id: 502,
        public_id: "0193a2c4-9b8a-7f6e-8d5c-4b3a29180f7e",
        organisation_id: 4,
        client_reference: "SUPPLIER-2231",
        recipient_name: "Kilimo Fresh Supplies",
        msisdn: null,
        destination_masked: "••••7731 · Equity Bank",
        provider_transaction_id: null,
        amount: "250000",
        currency: "KES",
        status: "PENDING_APPROVAL",
        created_at: "2026-11-11T08:20:00.000Z",
      },
    ],
    ledger_entry: [
      {
        ledger_entry_id: 70412,
        entry_type: "COLLECTION",
        description: "Received payment SJK3L9XQ2P",
        amount: "12500",
        currency: "KES",
        created_at: "2026-11-10T07:13:06.000Z",
      },
      {
        ledger_entry_id: 70433,
        entry_type: "PAYOUT",
        description: "Payout PAYROLL-NOV-014",
        amount: "25000",
        currency: "KES",
        created_at: "2026-11-10T13:00:41.000Z",
      },
    ],
  };
}

function auditTrail(): MockTables["audit_log"] {
  const row = (
    id: number,
    created_at: string,
    user_account_id: number,
    action: string,
    entity_type: string,
    entity_id: number,
    new_values: Record<string, unknown> | null,
    old_values: Record<string, unknown> | null = null
  ) => ({
    id,
    user_account_id,
    api_client_id: null,
    organisation_id: null,
    channel: "BACK_OFFICE",
    action,
    entity_type,
    entity_id,
    old_values,
    new_values,
    ip_address: "10.0.4.17",
    user_agent: "Mozilla/5.0 (X11; Linux x86_64)",
    created_at,
  });
  return [
    row(
      1,
      "2026-10-31T15:20:00.000Z",
      1,
      "CHANNEL_BLOCKED",
      "user_account",
      16,
      { channel: "BACK_OFFICE", status: "BLOCKED" },
      { channel: "BACK_OFFICE", status: "ACTIVE" }
    ),
    row(
      2,
      "2026-11-03T09:05:00.000Z",
      1,
      "STAFF_STATUS_CHANGED",
      "user_account",
      15,
      { status: "SUSPENDED" },
      { status: "ACTIVE" }
    ),
    row(3, "2026-11-04T10:30:00.000Z", 1, "STAFF_CREATED", "user_account", 17, {
      username: "alex.kimani",
      status: "PENDING",
      phone_number: maskMsisdn("254712000117"),
    }),
    row(4, "2026-11-04T10:31:00.000Z", 1, "STAFF_ROLE_ASSIGNED", "user_account", 17, {
      role_code: "PSP_ONBOARDING_OFFICER",
    }),
    row(5, "2026-11-11T06:58:00.000Z", 9, "LOGIN_SUCCESS", "user_account", 9, null),
  ];
}

export function createSeed(): MockStore {
  const staff = identity();
  const { files, ...merchants } = merchantSeed();
  const tables: MockTables = {
    ...staff,
    ...merchants,
    person: [...staff.person, ...merchants.person],
    audit_log: [...auditTrail(), ...merchants.audit_log],
    ...transactions(),
    organisation_user: [],
    api_client: [],
    collection_merchant: [],
    collection_account: [],
    merchant_service: [],
    merchant_collection_account: [],
    fee_plan: [],
    fee_plan_window: [],
    payout_merchant: [],
    webhook_retry_policy: [],
    beneficiary: [],
    name_enquiry: [],
  };
  addSetupSeed(tables);
  return {
    ...tables,
    files: new Map(
      files.map(([url, content]) => [url, { mimeType: "application/pdf", contentBase64: content }])
    ),
    sessions: new Map(),
    refreshTokens: new Map(),
    loginChallenges: new Map(),
    resetChallenges: new Map(),
    failedLogins: new Map(),
    passwords: new Map(),
    passwordHistory: new Map(),
    idempotency: new Map(),
  };
}
