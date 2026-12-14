import { payoutSeed } from "./seed-payouts";
import { PERMISSION_NAMES, ROLES, type PermissionCode } from "../auth/catalog";
import type { MockStore, MockTables, Person, UserAccount } from "@/types/db";
import { merchantSeed } from "./seed-merchants";
import { collectionSeed } from "./seed-collections";
import { addSetupSeed } from "./seed-setup";
import { addLedgerSeed } from "./seed-ledger";

// Demo data for mock mode. Every person, merchant and number here is invented; phone numbers are
// masked wherever a route returns them. One staff account per staff role, plus second holders
// for maker-checker, and accounts that can't sign in.

/** Every demo account's password in mock mode (README → Demo accounts). */
export const MOCK_PASSWORD = "onwards-demo";
/** The one-time sign-in code in mock mode; no SMS or email is sent. */
export const MOCK_OTP_CODE = "123456";
/** The account the sign-in page offers as its demo. */
export const MOCK_DEMO_USERNAME = "super.admin";
/** The accounts the sign-in page lists in mock mode, one per workspace a tester needs. */
export const MOCK_TEST_ACCOUNTS: readonly { username: string; role: string }[] = [
  { username: "super.admin", role: "Super admin: every workspace and action" },
  { username: "john.doe", role: "Admin: users, roles and audit log" },
  { username: "faith.njeri", role: "COO: operations and preparing payouts" },
  { username: "brian.otieno", role: "CBO: merchants, KYB and features" },
  { username: "joseph.mwangi", role: "Finance: approves payouts and platform payments" },
  { username: "lucy.chebet", role: "Finance: second approver (maker-checker)" },
  { username: "peter.kamau", role: "Payouts: prepares payouts and bulk files" },
  { username: "grace.wambui", role: "Collections: works suspense and webhooks" },
  { username: "david.ouma", role: "Onboarding: captures merchants and reviews KYB" },
];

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
    roles: ["PSP_ADMIN"],
  },
  { username: "ian.mugo", first: "Ian", last: "Mugo", phone: "254712000102", roles: ["PSP_ADMIN"] },
  {
    username: "brian.otieno",
    first: "Brian",
    last: "Otieno",
    phone: "254712000103",
    roles: ["PSP_CBO"],
  },
  {
    username: "achieng.odera",
    first: "Achieng",
    last: "Odera",
    phone: "254712000104",
    roles: ["PSP_CBO"],
  },
  {
    username: "kevin.mutua",
    first: "Kevin",
    last: "Mutua",
    phone: "254712000105",
    roles: ["PSP_CBO"],
  },
  {
    username: "faith.njeri",
    first: "Faith",
    last: "Njeri",
    phone: "254712000106",
    roles: ["PSP_COO"],
  },
  {
    username: "daniel.kiprop",
    first: "Daniel",
    last: "Kiprop",
    phone: "254712000107",
    roles: ["PSP_COO"],
  },
  {
    username: "mercy.wambui",
    first: "Mercy",
    last: "Wambui",
    phone: "254712000108",
    roles: ["PSP_COO"],
  },
  {
    username: "joseph.mwangi",
    first: "Joseph",
    last: "Mwangi",
    phone: "254712000109",
    roles: ["PSP_FINANCE"],
  },
  {
    username: "lucy.chebet",
    first: "Lucy",
    last: "Chebet",
    phone: "254712000110",
    roles: ["PSP_FINANCE"],
  },
  {
    username: "peter.omondi",
    first: "Peter",
    last: "Omondi",
    phone: "254712000111",
    roles: ["PSP_FINANCE"],
  },
  {
    username: "grace.akinyi",
    first: "Grace",
    last: "Akinyi",
    phone: "254712000112",
    roles: ["PSP_FINANCE"],
  },
  {
    username: "samuel.kariuki",
    first: "Samuel",
    last: "Kariuki",
    phone: "254712000113",
    roles: ["PSP_CEO"],
  },
  {
    username: "nancy.atieno",
    first: "Nancy",
    last: "Atieno",
    phone: "254712000114",
    roles: ["PSP_COO", "PSP_FINANCE"],
  },
  {
    username: "tom.ochieng",
    first: "Tom",
    last: "Ochieng",
    phone: "254712000115",
    roles: ["PSP_COO"],
    status: "SUSPENDED",
  },
  {
    username: "rose.nyambura",
    first: "Rose",
    last: "Nyambura",
    phone: "254712000116",
    roles: ["PSP_FINANCE"],
    blocked: "Left the finance team on 31 Oct",
  },
  {
    username: "alex.kimani",
    first: "Alex",
    last: "Kimani",
    phone: "254712000117",
    roles: ["PSP_CBO"],
    status: "PENDING",
  },
  {
    username: "peter.kamau",
    first: "Peter",
    last: "Kamau",
    phone: "254712000122",
    roles: ["PSP_PAYOUT"],
  },
  {
    username: "grace.wambui",
    first: "Grace",
    last: "Wambui",
    phone: "254712000120",
    roles: ["PSP_COLLECTIONS"],
  },
  {
    username: "david.ouma",
    first: "David",
    last: "Ouma",
    phone: "254712000121",
    roles: ["PSP_ONBOARDING"],
  },
  {
    username: "jane.wairimu",
    first: "Jane",
    last: "Wairimu",
    phone: "254712000118",
    roles: ["MERCHANT_MAKER"],
    userType: "ORGANISATION_USER",
  },
  // Every staff permission. Maker-checker still holds: it cannot approve work it made itself.
  {
    username: "super.admin",
    first: "Super",
    last: "Admin",
    phone: "254712000119",
    roles: ["PSP_SUPER_ADMIN"],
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
    is_system: true,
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
    ledger_entry: [],
    ledger_account: [],
    ledger_entry_line: [],
    ledger_adjustment: [],
    float_sweep: [],
    ...payoutSeed(),
    ...collectionSeed(),
    organisation_user: [],
    api_client: [],
    collection_merchant: [],
    collection_account: [],
    payment_provider: [],
    merchant_service: [],
    merchant_collection_account: [],
    fee_plan: [],
    fee_plan_tier: [],
    fee_plan_window: [],
    payout_merchant: [],
    webhook_retry_policy: [],
    beneficiary: [],
    name_enquiry: [],
  };
  addSetupSeed(tables);
  addLedgerSeed(tables);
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
    payoutAccountVersions: new Map(tables.payout_account.map((account) => [account.id, 1])),
    payoutProviderVersions: new Map(tables.payout_provider.map((provider) => [provider.id, 1])),
    payoutRouteVersions: new Map(tables.payout_route.map((route) => [route.id, 1])),
    pendingPayoutBalanceQueries: new Map(),
  };
}
