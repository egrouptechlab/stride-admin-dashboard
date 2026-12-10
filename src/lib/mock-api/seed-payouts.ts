import type { MockTables, PrincipalType } from "@/types/db";

// Payouts for the seeded merchants (contract → Payouts, PAY-01). Every name, number and reference
// is invented. Merchants: 1 Acme Traders, 2 Baraka Hardware, 4 Mama Mboga Fresh (payout enabled).
// Staff: 8 mercy.wambui (COO, who prepares), 9 joseph.mwangi and 10 lucy.chebet (Finance, who approve).
// Awaiting approval: 502 and 512 (made by the operator; 512 has a PEP screen in review), 515 (a
// settlement job), batch 2 (made by joseph.mwangi: four eyes), 514 (Acme's ERP: Acme decides) and
// 518 (made by joseph.mwangi, with an open sanctions hit and PEP review). Open screening: 512, 513, 518.
// Merchant principals: 21 jane.wairimu (Acme user), api_clients 1 "Acme ERP" and 3 "Baraka payroll".
// Raw provider payloads hold full numbers, as providers send them; the BFF masks them on the way out.

type PayoutTables = Pick<
  MockTables,
  | "payout"
  | "payout_provider"
  | "bank"
  | "payout_account"
  | "payout_account_balance"
  | "payout_route"
  | "payout_batch"
  | "payout_attempt"
  | "payout_attempt_event"
  | "provider_payout_message"
  | "payout_approval"
  | "payout_screening"
  | "ledger_hold"
  | "payout_webhook"
  | "payout_webhook_attempt"
>;

const OPERATOR = 8;
const APPROVER = 9;
const SECOND_APPROVER = 10;
const ACME_USER = 21;
const ACME_ERP = 1;
const BARAKA_PAYROLL = 3;

const later = (iso: string, seconds: number) =>
  new Date(Date.parse(iso) + seconds * 1000).toISOString();
const hoursAgo = (hours: number) =>
  new Date(Math.floor((Date.now() - hours * 3_600_000) / 1000) * 1000).toISOString();
const minutesAgo = (minutes: number) =>
  new Date(Math.floor((Date.now() - minutes * 60_000) / 1000) * 1000).toISOString();

const PROVIDERS: MockTables["payout_provider"] = [
  [1, "SAFKE", "Safaricom M-Pesa", "MNO", 3600],
  [2, "AIRTELKE", "Airtel Money", "MNO", 3600],
  [3, "PESALINK", "PesaLink", "SWITCH", 7200],
  [4, "KCB_EFT", "KCB Bank", "BANK", 86400],
].map(([id, code, name, type, maxAge]) => ({
  id: id as number,
  provider_code: code as string,
  name: name as string,
  provider_type: type as string,
  country_code: "KE",
  max_unknown_age_seconds: maxAge as number,
  status: "ACTIVE",
}));

const BANKS: MockTables["bank"] = [
  [1, "01", "KCB Bank", true, true],
  [2, "68", "Equity Bank", true, true],
  [3, "11", "Co-operative Bank", true, true],
  [4, "07", "NCBA Bank", false, true],
].map(([id, code, name, pesalink, eft]) => ({
  id: id as number,
  country_code: "KE",
  bank_code: code as string,
  name: name as string,
  account_number_pattern: null,
  pesalink_enabled: pesalink as boolean,
  eft_enabled: eft as boolean,
  status: "ACTIVE",
}));

const ACCOUNTS: MockTables["payout_account"] = [
  [1, 1, "B2C_SHORTCODE", "600100", "M-Pesa B2C account", "500000"],
  [2, 2, "B2C_SHORTCODE", "700200", "Airtel Money B2C account", "200000"],
  [3, 3, "BANK_ACCOUNT", "1100223344", "PesaLink float account (KCB)", "1000000"],
  [4, 4, "BANK_ACCOUNT", "1100556677", "KCB EFT float account", "2000000"],
  [5, 1, "B2C_SHORTCODE", "600300", "M-Pesa B2B account", "300000"],
].map(([id, provider, type, identifier, name, threshold]) => ({
  id: id as number,
  payment_provider_id: provider as number,
  account_type: type as string,
  identifier: identifier as string,
  name: name as string,
  currency: "KES",
  low_balance_threshold: threshold as string,
  status: "ACTIVE",
}));

const ACCOUNT_BALANCES: MockTables["payout_account_balance"] = [
  [1, 1, "450000.25", "BALANCE_QUERY", minutesAgo(5)],
  [2, 1, "470000.50", "STATEMENT", hoursAgo(2)],
  [3, 2, "225000.00", "RESULT_CALLBACK", minutesAgo(15)],
  [4, 3, "999999.99", "MANUAL", minutesAgo(65)],
  [5, 4, "2100456.78", "STATEMENT", minutesAgo(30)],
  [6, 5, "275000.25", "RESULT_CALLBACK", minutesAgo(10)],
  [7, 5, "320000.00", "BALANCE_QUERY", hoursAgo(2)],
].map(([id, accountId, balance, source, reportedAt]) => ({
  id: id as number,
  payout_account_id: accountId as number,
  available_balance: balance as string,
  source: source as string,
  reported_at: reportedAt as string,
}));

const ROUTES: MockTables["payout_route"] = [
  [1, "MOBILE_MONEY", "MOBILE_MONEY", 1, 1, "10", "150000", 10],
  [2, "MOBILE_MONEY", "MOBILE_MONEY", 2, 2, "10", "150000", 10],
  [3, "BANK_ACCOUNT", "PESALINK", null, 3, "1", "999999", 10],
  [4, "BANK_ACCOUNT", "BANK_EFT", null, 4, "1", "10000000", 20],
  [5, "PESALINK_PHONE", "PESALINK", null, 3, "1", "999999", 10],
  [6, "TILL", "B2B", null, 5, "10", "250000", 10],
  [7, "PAYBILL", "B2B", null, 5, "10", "250000", 10],
].map(([id, destination, rail, provider, account, min, max, priority]) => ({
  id: id as number,
  country_code: "KE",
  destination_type: destination as string,
  rail: rail as string,
  destination_provider_id: provider as number | null,
  payout_account_id: account as number,
  min_amount: min as string,
  max_amount: max as string,
  priority: priority as number,
  active: true,
}));

interface AttemptSpec {
  status: string;
  receipt?: string;
  code?: string;
  desc?: string;
  final?: boolean;
  returnedName?: string;
  providerFee?: string;
  checks?: number;
  /** [from, to, source, result code, seconds after the payout was created]. */
  events: [string | null, string, string, string | null, number][];
  /** [message type, provider message id, seconds after creation, raw payload]. */
  messages?: [string, string, number, unknown][];
}

interface PayoutSpec {
  id: number;
  publicId: string;
  org: number;
  ref: string;
  batch?: number;
  purpose: string;
  origin: string;
  originRef?: string;
  beneficiary?: number;
  dest: string;
  recipient: string;
  msisdn?: string;
  masked: string;
  destProvider?: number;
  bank?: number;
  amount: string;
  fee: string;
  narration?: string;
  status: string;
  failure?: [string, string | null];
  requester?: [PrincipalType, number];
  created: string;
  /** Seconds after creation the payout finished (success, failure, cancellation). */
  doneAfter?: number;
  route?: number;
  attempts?: AttemptSpec[];
  hold?: "ACTIVE" | "CAPTURED" | "RELEASED";
  screening?: [string, string, string?, number?][];
  approvals?: [number, "ORGANISATION_USER" | "PLATFORM_STAFF", string, string?][];
  webhooks?: [string, string, number][];
}

/** An M-Pesa B2C result callback, as Safaricom sends it. */
const b2cResult = (spec: {
  code: number;
  desc: string;
  conversation: string;
  originator: string;
  receipt?: string;
  amount?: string;
  phone?: string;
  name?: string;
}) => ({
  Result: {
    ResultType: 0,
    ResultCode: spec.code,
    ResultDesc: spec.desc,
    OriginatorConversationID: spec.originator,
    ConversationID: spec.conversation,
    TransactionID: spec.receipt ?? "SJL0000000",
    ...(spec.receipt && {
      ResultParameters: {
        ResultParameter: [
          { Key: "TransactionAmount", Value: Number(spec.amount) },
          { Key: "TransactionReceipt", Value: spec.receipt },
          { Key: "ReceiverPartyPublicName", Value: `${spec.phone} - ${spec.name}` },
          { Key: "TransactionCompletedDateTime", Value: "10.11.2026 16:00:41" },
          { Key: "B2CUtilityAccountAvailableFunds", Value: 1823450.0 },
        ],
      },
    }),
  },
});

const ok = "The service request is processed successfully.";

const SPECS: PayoutSpec[] = [
  {
    id: 501,
    publicId: "0193a2c0-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
    org: 2,
    ref: "PAYROLL-NOV-014",
    purpose: "SALARY",
    origin: "MERCHANT_API",
    dest: "MOBILE_MONEY",
    recipient: "Otieno Wekesa",
    msisdn: "254722334455",
    masked: "••••••4455",
    destProvider: 1,
    amount: "25000",
    fee: "50",
    narration: "November salary",
    status: "SUCCESS",
    requester: ["ORGANISATION_APP", BARAKA_PAYROLL],
    created: "2026-11-10T13:00:00.000Z",
    doneAfter: 41,
    route: 1,
    hold: "CAPTURED",
    screening: [
      ["SANCTIONS", "CLEAR"],
      ["VELOCITY", "CLEAR"],
    ],
    attempts: [
      {
        status: "SUCCESS",
        receipt: "SJL8P3ZK1D",
        code: "0",
        desc: ok,
        returnedName: "OTIENO WEKESA",
        providerFee: "33",
        events: [
          [null, "CREATED", "SYSTEM", null, 3],
          ["CREATED", "SUBMITTED", "API", null, 3],
          ["SUBMITTED", "ACCEPTED", "API", "0", 4],
          ["ACCEPTED", "SUCCESS", "CALLBACK", "0", 41],
        ],
        messages: [
          [
            "RESULT",
            "AG_20261110_7f3c9a1b2d",
            41,
            b2cResult({
              code: 0,
              desc: ok,
              conversation: "AG_20261110_7f3c9a1b2d",
              originator: "PO-501-1",
              receipt: "SJL8P3ZK1D",
              amount: "25000",
              phone: "254722334455",
              name: "Otieno Wekesa",
            }),
          ],
        ],
      },
    ],
    webhooks: [["PAYOUT_SUCCESS", "DELIVERED", 1]],
  },
  {
    id: 502,
    publicId: "0193a2c4-9b8a-7f6e-8d5c-4b3a29180f7e",
    org: 4,
    ref: "SUPPLIER-2231",
    purpose: "SUPPLIER",
    origin: "MERCHANT_PORTAL",
    dest: "BANK_ACCOUNT",
    recipient: "Kilimo Fresh Supplies",
    masked: "••••7731",
    bank: 2,
    amount: "250000",
    fee: "150",
    narration: "Invoice 2231 produce",
    status: "PENDING_APPROVAL",
    requester: ["PLATFORM_STAFF", OPERATOR],
    created: "2026-11-11T08:20:00.000Z",
    hold: "ACTIVE",
    screening: [
      ["SANCTIONS", "CLEAR"],
      ["FRAUD_RULES", "CLEAR"],
    ],
    webhooks: [["PAYOUT_PENDING_APPROVAL", "DELIVERED", 1]],
  },
  {
    id: 503,
    publicId: "0193a2d1-1c2d-7e3f-8a4b-5c6d7e8f9a01",
    org: 1,
    ref: "ACME-NOV-W2-001",
    batch: 1,
    purpose: "DISBURSEMENT",
    origin: "BATCH",
    dest: "MOBILE_MONEY",
    recipient: "Wanjiku Kamau",
    msisdn: "254711223344",
    masked: "••••••3344",
    destProvider: 1,
    amount: "1500",
    fee: "15",
    status: "SUCCESS",
    requester: ["PLATFORM_STAFF", OPERATOR],
    created: "2026-11-11T09:00:00.000Z",
    doneAfter: 22,
    route: 1,
    hold: "CAPTURED",
    screening: [["SANCTIONS", "CLEAR"]],
    attempts: [
      {
        status: "SUCCESS",
        receipt: "SJM2K7QW4E",
        code: "0",
        desc: ok,
        returnedName: "WANJIKU KAMAU",
        providerFee: "13",
        events: [
          [null, "CREATED", "SYSTEM", null, 3],
          ["CREATED", "SUBMITTED", "API", null, 3],
          ["SUBMITTED", "SUCCESS", "CALLBACK", "0", 22],
        ],
        messages: [
          [
            "RESULT",
            "AG_20261111_1a2b3c4d5e",
            22,
            b2cResult({
              code: 0,
              desc: ok,
              conversation: "AG_20261111_1a2b3c4d5e",
              originator: "PO-503-1",
              receipt: "SJM2K7QW4E",
              amount: "1500",
              phone: "254711223344",
              name: "Wanjiku Kamau",
            }),
          ],
        ],
      },
    ],
    webhooks: [["PAYOUT_SUCCESS", "DELIVERED", 1]],
  },
  {
    id: 504,
    publicId: "0193a2d1-2d3e-7f4a-9b5c-6d7e8f9a0b12",
    org: 1,
    ref: "ACME-NOV-W2-002",
    batch: 1,
    purpose: "DISBURSEMENT",
    origin: "BATCH",
    dest: "MOBILE_MONEY",
    recipient: "Juma Hassan",
    msisdn: "254733445566",
    masked: "••••••5566",
    destProvider: 1,
    amount: "2300",
    fee: "15",
    status: "FAILED",
    failure: ["INVALID_ACCOUNT", "The recipient is not registered for M-Pesa"],
    requester: ["PLATFORM_STAFF", OPERATOR],
    created: "2026-11-11T09:00:01.000Z",
    doneAfter: 18,
    route: 1,
    hold: "RELEASED",
    screening: [["SANCTIONS", "CLEAR"]],
    attempts: [
      {
        status: "FAILED",
        code: "2040",
        desc: "Receiver party is not a registered M-Pesa customer",
        final: true,
        events: [
          [null, "CREATED", "SYSTEM", null, 3],
          ["CREATED", "SUBMITTED", "API", null, 3],
          ["SUBMITTED", "FAILED", "CALLBACK", "2040", 18],
        ],
        messages: [
          [
            "RESULT",
            "AG_20261111_2b3c4d5e6f",
            18,
            b2cResult({
              code: 2040,
              desc: "Receiver party is not a registered M-Pesa customer",
              conversation: "AG_20261111_2b3c4d5e6f",
              originator: "PO-504-1",
            }),
          ],
        ],
      },
    ],
    webhooks: [["PAYOUT_FAILED", "FAILED", 3]],
  },
  {
    id: 505,
    publicId: "0193a2d1-3e4f-7a5b-8c6d-7e8f9a0b1c23",
    org: 1,
    ref: "ACME-NOV-W2-003",
    batch: 1,
    purpose: "DISBURSEMENT",
    origin: "BATCH",
    dest: "MOBILE_MONEY",
    recipient: "Achieng Otieno",
    msisdn: "254745667788",
    masked: "••••••7788",
    destProvider: 1,
    amount: "4100",
    fee: "15",
    status: "UNKNOWN",
    requester: ["PLATFORM_STAFF", OPERATOR],
    created: "2026-11-11T09:00:02.000Z",
    route: 1,
    hold: "ACTIVE",
    screening: [["SANCTIONS", "CLEAR"]],
    attempts: [
      {
        status: "UNKNOWN",
        code: "1037",
        desc: "DS timeout user cannot be reached",
        checks: 3,
        events: [
          [null, "CREATED", "SYSTEM", null, 3],
          ["CREATED", "SUBMITTED", "API", null, 3],
          ["SUBMITTED", "UNKNOWN", "CALLBACK", "1037", 95],
          ["UNKNOWN", "UNKNOWN", "STATUS_QUERY", "1037", 1895],
        ],
        messages: [
          [
            "TIMEOUT",
            "AG_20261111_3c4d5e6f7a",
            95,
            b2cResult({
              code: 1037,
              desc: "DS timeout user cannot be reached",
              conversation: "AG_20261111_3c4d5e6f7a",
              originator: "PO-505-1",
            }),
          ],
        ],
      },
    ],
  },
  {
    id: 506,
    publicId: "0193a2e0-4f5a-7b6c-9d7e-8f9a0b1c2d34",
    org: 2,
    ref: "BARAKA-SUP-7781",
    purpose: "SUPPLIER",
    origin: "MERCHANT_API",
    dest: "BANK_ACCOUNT",
    recipient: "Mabati Rolling Mills Ltd",
    masked: "••••4321",
    bank: 1,
    amount: "85000",
    fee: "100",
    narration: "Roofing sheets PO 7781",
    status: "SUBMITTED",
    requester: ["ORGANISATION_APP", BARAKA_PAYROLL],
    created: hoursAgo(1),
    route: 3,
    hold: "ACTIVE",
    screening: [
      ["SANCTIONS", "CLEAR"],
      ["FRAUD_RULES", "CLEAR"],
    ],
    attempts: [
      {
        status: "SUBMITTED",
        events: [
          [null, "CREATED", "SYSTEM", null, 3],
          ["CREATED", "SUBMITTED", "API", null, 4],
        ],
      },
    ],
  },
  {
    id: 507,
    publicId: "0193a2e5-5a6b-7c7d-8e8f-9a0b1c2d3e45",
    org: 1,
    ref: "po_01HZXB7R1F2Q",
    purpose: "REFUND",
    origin: "COLLECTION_REFUND",
    originRef: "suspense_case:4",
    dest: "MOBILE_MONEY",
    recipient: "M-Pesa customer",
    msisdn: "254798112233",
    masked: "••••••2233",
    destProvider: 1,
    amount: "1200",
    fee: "0",
    narration: "Refund of unmatched payment",
    status: "SUBMITTED",
    created: "2026-11-10T12:40:00.000Z",
    route: 1,
    hold: "ACTIVE",
    screening: [["SANCTIONS", "CLEAR"]],
    attempts: [
      {
        status: "ACCEPTED",
        code: "0",
        desc: "Accept the service request successfully.",
        events: [
          [null, "CREATED", "SYSTEM", null, 3],
          ["CREATED", "SUBMITTED", "API", null, 3],
          ["SUBMITTED", "ACCEPTED", "API", "0", 4],
        ],
      },
    ],
  },
  {
    id: 508,
    publicId: "0193a2e8-6b7c-7d8e-9f0a-0b1c2d3e4f56",
    org: 2,
    ref: "SETTLE-BARAKA-1110",
    purpose: "SETTLEMENT",
    origin: "SETTLEMENT_JOB",
    originRef: "settlement:1110",
    dest: "BANK_ACCOUNT",
    recipient: "Baraka Hardware Ltd",
    masked: "••••9012",
    bank: 2,
    amount: "182000",
    fee: "0",
    narration: "Daily settlement 10 Nov",
    status: "APPROVED",
    created: "2026-11-11T03:00:00.000Z",
    route: 4,
    hold: "ACTIVE",
    screening: [["SANCTIONS", "CLEAR"]],
    approvals: [[APPROVER, "PLATFORM_STAFF", "APPROVED"]],
    attempts: [
      {
        status: "FAILED",
        code: "503",
        desc: "Service unavailable: bank switch down before acceptance",
        final: false,
        events: [
          [null, "CREATED", "SYSTEM", null, 900],
          ["CREATED", "SUBMITTED", "API", null, 900],
          ["SUBMITTED", "FAILED", "API", "503", 931],
        ],
      },
    ],
  },
  {
    id: 509,
    publicId: "0193a2ea-7c8d-7e9f-8a0b-1c2d3e4f5a67",
    org: 4,
    ref: "MM-OTHER-0092",
    purpose: "OTHER",
    origin: "MERCHANT_PORTAL",
    dest: "MOBILE_MONEY",
    recipient: "Samuel Kiptoo",
    msisdn: "254100223344",
    masked: "••••••3344",
    destProvider: 2,
    amount: "7800",
    fee: "20",
    status: "CANCELLED",
    requester: ["PLATFORM_STAFF", OPERATOR],
    created: "2026-11-09T10:15:00.000Z",
    doneAfter: 5400,
    hold: "RELEASED",
    screening: [
      ["SANCTIONS", "HIT", "CONFIRMED_HIT", APPROVER],
      ["PEP", "CLEAR"],
    ],
  },
  {
    id: 510,
    publicId: "0193a2ec-8d9e-7f0a-9b1c-2d3e4f5a6b78",
    org: 2,
    ref: "PAYROLL-NOV-022",
    purpose: "SALARY",
    origin: "MERCHANT_API",
    dest: "MOBILE_MONEY",
    recipient: "Grace Mutheu",
    msisdn: "254701556677",
    masked: "••••••6677",
    destProvider: 1,
    amount: "12000",
    fee: "30",
    narration: "November salary",
    status: "RETURNED",
    failure: ["REVERSED", "Reversed by the provider: the recipient's account was closed"],
    requester: ["ORGANISATION_APP", BARAKA_PAYROLL],
    created: "2026-11-10T13:02:00.000Z",
    doneAfter: 86_400,
    route: 1,
    hold: "RELEASED",
    screening: [["SANCTIONS", "CLEAR"]],
    attempts: [
      {
        status: "SUCCESS",
        receipt: "SJL9Q4MN2C",
        code: "0",
        desc: ok,
        returnedName: "GRACE MUTHEU",
        providerFee: "23",
        events: [
          [null, "CREATED", "SYSTEM", null, 3],
          ["CREATED", "SUBMITTED", "API", null, 3],
          ["SUBMITTED", "SUCCESS", "CALLBACK", "0", 30],
        ],
        messages: [
          [
            "RESULT",
            "AG_20261110_4d5e6f7a8b",
            30,
            b2cResult({
              code: 0,
              desc: ok,
              conversation: "AG_20261110_4d5e6f7a8b",
              originator: "PO-510-1",
              receipt: "SJL9Q4MN2C",
              amount: "12000",
              phone: "254701556677",
              name: "Grace Mutheu",
            }),
          ],
          [
            "REVERSAL_NOTICE",
            "RV_20261111_5e6f7a8b9c",
            86_400,
            {
              Result: {
                ResultCode: 0,
                ResultDesc: "The transaction was reversed: receiver account closed",
                OriginalTransactionID: "SJL9Q4MN2C",
                DebitPartyName: "254701556677 - Grace Mutheu",
              },
            },
          ],
        ],
      },
    ],
    webhooks: [
      ["PAYOUT_SUCCESS", "DELIVERED", 1],
      ["PAYOUT_RETURNED", "DEAD", 6],
    ],
  },
  {
    id: 511,
    publicId: "0193a2ef-9e0f-7a1b-8c2d-3e4f5a6b7c89",
    org: 1,
    ref: "ACME-TILL-5521",
    purpose: "DISBURSEMENT",
    origin: "MERCHANT_PORTAL",
    dest: "TILL",
    recipient: "Kahawa Corner Cafe",
    masked: "••••4471",
    destProvider: 1,
    amount: "6400",
    fee: "25",
    status: "SUCCESS",
    requester: ["ORGANISATION_USER", ACME_USER],
    created: hoursAgo(3),
    doneAfter: 25,
    route: 6,
    hold: "CAPTURED",
    screening: [
      ["SANCTIONS", "CLEAR"],
      ["PEP", "REVIEW", "FALSE_POSITIVE", SECOND_APPROVER],
    ],
    approvals: [[SECOND_APPROVER, "PLATFORM_STAFF", "APPROVED"]],
    attempts: [
      {
        status: "SUCCESS",
        receipt: "SJN4T8VB6R",
        code: "0",
        desc: ok,
        providerFee: "0",
        events: [
          [null, "CREATED", "SYSTEM", null, 3],
          ["CREATED", "SUBMITTED", "API", null, 3],
          ["SUBMITTED", "SUCCESS", "CALLBACK", "0", 25],
        ],
      },
    ],
    webhooks: [["PAYOUT_SUCCESS", "DELIVERED", 1]],
  },
  {
    id: 512,
    publicId: "0193a2f2-0f1a-7b2c-9d3e-4f5a6b7c8d90",
    org: 4,
    ref: "MM-SUP-0101",
    purpose: "SUPPLIER",
    origin: "MERCHANT_PORTAL",
    dest: "PAYBILL",
    recipient: "Kenya Power",
    masked: "••••0042",
    destProvider: 1,
    amount: "32000",
    fee: "40",
    narration: "Cold room power bill",
    status: "PENDING_APPROVAL",
    requester: ["PLATFORM_STAFF", OPERATOR],
    created: hoursAgo(2),
    hold: "ACTIVE",
    screening: [
      ["SANCTIONS", "CLEAR"],
      ["PEP", "REVIEW"],
    ],
  },
  {
    id: 513,
    publicId: "0193a2f4-1a2b-7c3d-8e4f-5a6b7c8d9e01",
    org: 1,
    ref: "ACME-API-99120",
    purpose: "DISBURSEMENT",
    origin: "MERCHANT_API",
    dest: "PESALINK_PHONE",
    recipient: "Peter Njoroge",
    msisdn: "254722998877",
    masked: "••••••8877",
    amount: "3000",
    fee: "35",
    status: "VALIDATED",
    requester: ["ORGANISATION_APP", ACME_ERP],
    created: hoursAgo(0.25),
    screening: [
      ["SANCTIONS", "CLEAR"],
      ["FRAUD_RULES", "HIT"],
    ],
  },
  {
    id: 514,
    publicId: "0193a2f6-2b3c-7d4e-9f5a-6b7c8d9e0f12",
    org: 1,
    ref: "ACME-API-99133",
    purpose: "SUPPLIER",
    origin: "MERCHANT_API",
    dest: "MOBILE_MONEY",
    recipient: "Kariuki Hardware Supplies",
    msisdn: "254712889900",
    masked: "••••••9900",
    destProvider: 1,
    amount: "60000",
    fee: "60",
    narration: "Stock order 9133",
    status: "PENDING_APPROVAL",
    requester: ["ORGANISATION_APP", ACME_ERP],
    created: hoursAgo(1.5),
    hold: "ACTIVE",
    screening: [["SANCTIONS", "CLEAR"]],
  },
  {
    id: 515,
    publicId: "0193a2f8-3c4d-7e5f-8a6b-7c8d9e0f1a23",
    org: 1,
    ref: "SETTLE-ACME-1111",
    purpose: "SETTLEMENT",
    origin: "SETTLEMENT_JOB",
    originRef: "settlement:1111",
    beneficiary: 1,
    dest: "BANK_ACCOUNT",
    recipient: "Acme Traders Ltd",
    masked: "••••••7812",
    bank: 1,
    amount: "95000",
    fee: "0",
    narration: "Daily settlement 11 Nov",
    status: "PENDING_APPROVAL",
    created: hoursAgo(9),
    hold: "ACTIVE",
    screening: [["SANCTIONS", "CLEAR"]],
  },
  {
    id: 516,
    publicId: "0193a2fb-5e6f-7a7b-8c8d-9e0f1a2b3c45",
    org: 2,
    ref: "BARAKA-NOV-CASUALS-001",
    batch: 2,
    purpose: "SALARY",
    origin: "BATCH",
    dest: "MOBILE_MONEY",
    recipient: "Kevin Omondi",
    msisdn: "254723667788",
    masked: "••••••7788",
    destProvider: 1,
    amount: "4500",
    fee: "15",
    status: "PENDING_APPROVAL",
    requester: ["PLATFORM_STAFF", APPROVER],
    created: hoursAgo(5),
    hold: "ACTIVE",
    screening: [["SANCTIONS", "CLEAR"]],
  },
  {
    id: 517,
    publicId: "0193a2fb-6f7a-7b8c-9d0e-1f2a3b4c5d56",
    org: 2,
    ref: "BARAKA-NOV-CASUALS-002",
    batch: 2,
    purpose: "SALARY",
    origin: "BATCH",
    dest: "MOBILE_MONEY",
    recipient: "Mary Wanjiru",
    msisdn: "254745001122",
    masked: "••••••1122",
    destProvider: 2,
    amount: "3800",
    fee: "15",
    status: "PENDING_APPROVAL",
    requester: ["PLATFORM_STAFF", APPROVER],
    created: hoursAgo(5),
    hold: "ACTIVE",
    screening: [["SANCTIONS", "CLEAR"]],
  },
  {
    id: 518,
    publicId: "0193a2fd-7a8b-7c9d-8e0f-2a3b4c5d6e78",
    org: 1,
    ref: "ACME-STAFF-0518",
    purpose: "SUPPLIER",
    origin: "MERCHANT_PORTAL",
    dest: "BANK_ACCOUNT",
    recipient: "Horizon Imports FZE",
    masked: "••••6620",
    bank: 4,
    amount: "410000",
    fee: "200",
    narration: "Container deposit",
    status: "PENDING_APPROVAL",
    requester: ["PLATFORM_STAFF", APPROVER],
    created: hoursAgo(4),
    hold: "ACTIVE",
    screening: [
      ["SANCTIONS", "HIT"],
      ["PEP", "REVIEW"],
    ],
  },
];

/** The payout tables, built from the specs above. */
/** Each history route's destination: type, the provider paid into, or the bank. */
const HISTORY_ROUTES: Record<number, Pick<PayoutSpec, "dest" | "destProvider" | "bank">> = {
  1: { dest: "MOBILE_MONEY", destProvider: 1 },
  2: { dest: "MOBILE_MONEY", destProvider: 2 },
  3: { dest: "BANK_ACCOUNT", bank: 2 },
  4: { dest: "BANK_ACCOUNT", bank: 4 },
  6: { dest: "TILL", destProvider: 1 },
};
/** Who sends each history merchant's payouts. */
const HISTORY_SENDERS: Record<number, Pick<PayoutSpec, "purpose" | "origin" | "requester">> = {
  1: { purpose: "SUPPLIER", origin: "MERCHANT_API", requester: ["ORGANISATION_APP", ACME_ERP] },
  2: { purpose: "SALARY", origin: "MERCHANT_API", requester: ["ORGANISATION_APP", BARAKA_PAYROLL] },
  4: { purpose: "SETTLEMENT", origin: "SETTLEMENT_JOB" },
};

/**
 * Finished payouts over the last eight weeks, so the dashboard's trends, rates, completion
 * times and previous-period comparison (PAY-11) have a history. Dated from now, so they stay in the default periods.
 * [id, days ago, merchant, route, recipient, last digits, amount, fee, status, seconds to finish,
 * failure].
 */
function historySpecs(): PayoutSpec[] {
  const rows: [
    number,
    number,
    number,
    number,
    string,
    string,
    string,
    string,
    string,
    number,
    [string, string]?,
  ][] = [
    [601, 1, 2, 1, "Wanjiru Kamau", "1188", "18000", "30", "SUCCESS", 34],
    [602, 2, 1, 6, "Mwangaza Stores", "4410", "42000", "45", "SUCCESS", 52],
    [
      603,
      3,
      2,
      1,
      "Kibet Langat",
      "3302",
      "15000",
      "30",
      "FAILED",
      61,
      ["INVALID_ACCOUNT", "The recipient is not registered for M-Pesa"],
    ],
    [604, 4, 4, 3, "Mama Mboga Fresh Ltd", "7731", "230000", "120", "SUCCESS", 95],
    [605, 5, 2, 2, "Achieng Atieno", "9021", "9000", "25", "SUCCESS", 41],
    [606, 6, 1, 1, "Juma Hardware", "5520", "64000", "60", "SUCCESS", 120],
    [607, 8, 1, 3, "Unga Millers Ltd", "2290", "155000", "90", "SUCCESS", 240],
    [608, 9, 2, 1, "Odhiambo Otieno", "7140", "15000", "30", "SUCCESS", 25],
    [609, 11, 1, 4, "Pwani Packaging Ltd", "6603", "480000", "250", "SUCCESS", 1500],
    [
      610,
      12,
      2,
      2,
      "Nekesa Wafula",
      "8811",
      "11000",
      "25",
      "FAILED",
      75,
      ["LIMIT_EXCEEDED", "The recipient's wallet limit would be exceeded"],
    ],
    [611, 14, 4, 3, "Mama Mboga Fresh Ltd", "7731", "198000", "120", "SUCCESS", 180],
    [612, 16, 1, 1, "Kariuki Hardware Supplies", "9900", "38000", "45", "SUCCESS", 60],
    [
      613,
      18,
      2,
      1,
      "Chebet Ruto",
      "4471",
      "15000",
      "30",
      "RETURNED",
      86_400,
      ["REVERSED", "Reversed by the provider: the recipient's account was closed"],
    ],
    [614, 20, 1, 6, "Mwangaza Stores", "4410", "27000", "40", "SUCCESS", 75],
    [
      615,
      22,
      1,
      3,
      "Unga Millers Ltd",
      "2290",
      "99000",
      "90",
      "FAILED",
      420,
      ["INVALID_ACCOUNT", "The account number doesn't exist at the bank"],
    ],
    [616, 24, 2, 1, "Wanjiru Kamau", "1188", "18000", "30", "SUCCESS", 900],
    [617, 26, 4, 3, "Mama Mboga Fresh Ltd", "7731", "205000", "120", "SUCCESS", 210],
    [618, 27, 1, 1, "Juma Hardware", "5520", "52000", "60", "CANCELLED", 3600],
    [619, 31, 2, 1, "Wanjiru Kamau", "1188", "18000", "30", "SUCCESS", 40],
    [620, 33, 1, 6, "Mwangaza Stores", "4410", "36000", "45", "SUCCESS", 66],
    [621, 35, 4, 3, "Mama Mboga Fresh Ltd", "7731", "187000", "120", "SUCCESS", 140],
    [
      622,
      38,
      2,
      2,
      "Achieng Atieno",
      "9021",
      "9000",
      "25",
      "FAILED",
      80,
      ["LIMIT_EXCEEDED", "The recipient's wallet limit would be exceeded"],
    ],
    [623, 40, 1, 1, "Juma Hardware", "5520", "58000", "60", "SUCCESS", 95],
    [624, 42, 2, 1, "Odhiambo Otieno", "7140", "15000", "30", "SUCCESS", 30],
    [625, 45, 1, 3, "Unga Millers Ltd", "2290", "142000", "90", "SUCCESS", 260],
    [626, 47, 4, 3, "Mama Mboga Fresh Ltd", "7731", "176000", "120", "SUCCESS", 190],
    [
      627,
      50,
      2,
      1,
      "Kibet Langat",
      "3302",
      "15000",
      "30",
      "FAILED",
      55,
      ["INVALID_ACCOUNT", "The recipient is not registered for M-Pesa"],
    ],
    [628, 53, 1, 4, "Pwani Packaging Ltd", "6603", "455000", "250", "SUCCESS", 1700],
    [629, 55, 2, 1, "Wanjiru Kamau", "1188", "18000", "30", "SUCCESS", 48],
    [630, 57, 1, 1, "Kariuki Hardware Supplies", "9900", "31000", "45", "SUCCESS", 70],
  ];
  return rows.map(([id, days, org, route, recipient, last, amount, fee, status, done, failure]) => {
    const attempt: AttemptSpec | undefined =
      status === "CANCELLED"
        ? undefined
        : status === "FAILED"
          ? {
              status: "FAILED",
              code: failure![0] === "LIMIT_EXCEEDED" ? "2040" : "2001",
              desc: failure![1],
              final: true,
              events: [
                [null, "CREATED", "SYSTEM", null, 3],
                ["CREATED", "SUBMITTED", "API", null, 3],
                [
                  "SUBMITTED",
                  "FAILED",
                  "CALLBACK",
                  failure![0] === "LIMIT_EXCEEDED" ? "2040" : "2001",
                  done,
                ],
              ],
            }
          : {
              status: "SUCCESS",
              receipt: `SKH${id}Q${days}X`,
              code: "0",
              desc: ok,
              returnedName: recipient.toUpperCase(),
              events: [
                [null, "CREATED", "SYSTEM", null, 3],
                ["CREATED", "SUBMITTED", "API", null, 3],
                ["SUBMITTED", "SUCCESS", "CALLBACK", "0", status === "RETURNED" ? 45 : done],
              ],
            };
    return {
      id,
      publicId: `0193a4${(id - 600).toString(16).padStart(2, "0")}-6a7b-7c8d-9e0f-${id.toString(16).padStart(12, "0")}`,
      org,
      ref: `HIST-${id}`,
      ...HISTORY_SENDERS[org],
      ...HISTORY_ROUTES[route],
      recipient,
      masked: `••••••${last}`,
      amount,
      fee,
      status,
      failure,
      created: hoursAgo(24 * days + (id % 7) + 1),
      doneAfter: done,
      route: attempt ? route : undefined,
      attempts: attempt ? [attempt] : undefined,
      hold: status === "SUCCESS" ? "CAPTURED" : "RELEASED",
      ...(status === "CANCELLED" && {
        approvals: [[ACME_USER, "ORGANISATION_USER", "REJECTED", "Paid by cheque instead"]],
      }),
    } satisfies PayoutSpec;
  });
}

export function payoutSeed(): PayoutTables {
  const tables: PayoutTables = {
    payout: [],
    payout_provider: structuredClone(PROVIDERS),
    bank: structuredClone(BANKS),
    payout_account: structuredClone(ACCOUNTS),
    payout_account_balance: structuredClone(ACCOUNT_BALANCES),
    payout_route: structuredClone(ROUTES),
    payout_batch: [
      {
        id: 1,
        public_id: "0193a2d0-0b1c-7d2e-8f3a-4b5c6d7e8f90",
        organisation_id: 1,
        client_batch_reference: "ACME-NOV-W2",
        source: "FILE_UPLOAD",
        file_name: "acme-november-week2.csv",
        file_sha256: "a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1",
        currency: "KES",
        item_count: 3,
        total_amount: "7900",
        status: "PROCESSING",
        created_by_principal_type: "PLATFORM_STAFF",
        created_by_principal_id: OPERATOR,
        created_at: "2026-11-11T08:58:00.000Z",
        updated_at: "2026-11-11T09:00:02.000Z",
        completed_at: null,
        validation_errors: [],
        rejected_by: null,
      },
      {
        id: 2,
        public_id: "0193a2fa-4d5e-7f6a-9b7c-8d9e0f1a2b34",
        organisation_id: 2,
        client_batch_reference: "BARAKA-NOV-CASUALS",
        source: "FILE_UPLOAD",
        file_name: "baraka-casuals-week46.csv",
        file_sha256: "b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2",
        currency: "KES",
        item_count: 2,
        total_amount: "8300",
        status: "PENDING_APPROVAL",
        created_by_principal_type: "PLATFORM_STAFF",
        created_by_principal_id: APPROVER,
        created_at: hoursAgo(5),
        updated_at: hoursAgo(5),
        completed_at: null,
        validation_errors: [],
        rejected_by: null,
      },
      {
        id: 3,
        public_id: "0193a310-1b2c-7d3e-8f4a-5b6c7d8e9f01",
        organisation_id: 1,
        client_batch_reference: "ACME-EMPTY-CLOSEOUT",
        source: "FILE_UPLOAD",
        file_name: "acme-closeout.csv",
        file_sha256: null,
        currency: "KES",
        item_count: 0,
        total_amount: "0",
        status: "COMPLETED",
        created_by_principal_type: "PLATFORM_STAFF",
        created_by_principal_id: OPERATOR,
        created_at: "2026-11-09T08:00:00.000Z",
        updated_at: "2026-11-09T08:01:00.000Z",
        completed_at: "2026-11-09T08:01:00.000Z",
        validation_errors: [],
        rejected_by: null,
      },
    ],
    payout_attempt: [],
    payout_attempt_event: [],
    provider_payout_message: [],
    payout_approval: [],
    payout_screening: [],
    ledger_hold: [],
    payout_webhook: [],
    payout_webhook_attempt: [],
  };

  for (const spec of [...SPECS, ...historySpecs()]) {
    const done = spec.doneAfter === undefined ? null : later(spec.created, spec.doneAfter);
    const reserved = spec.hold ? later(spec.created, 2) : null;
    const submitted = spec.attempts?.length ? later(spec.created, 3) : null;
    const lastEvent = spec.attempts?.at(-1)?.events.at(-1)?.[4];
    const updated =
      done ?? (lastEvent !== undefined ? later(spec.created, lastEvent) : spec.created);
    tables.payout.push({
      id: spec.id,
      public_id: spec.publicId,
      organisation_id: spec.org,
      client_reference: spec.ref,
      payout_batch_id: spec.batch ?? null,
      purpose: spec.purpose,
      origin_system: spec.origin,
      origin_reference: spec.originRef ?? null,
      beneficiary_id: spec.beneficiary ?? null,
      destination_type: spec.dest,
      country_code: "KE",
      recipient_name: spec.recipient,
      msisdn: spec.msisdn ?? null,
      destination_masked: spec.masked,
      destination_provider_id: spec.destProvider ?? null,
      bank_id: spec.bank ?? null,
      currency: "KES",
      amount: spec.amount,
      fee_amount: spec.fee,
      narration: spec.narration ?? null,
      payout_route_id: spec.route ?? null,
      status: spec.status,
      failure_code: spec.failure?.[0] ?? null,
      failure_detail: spec.failure?.[1] ?? null,
      requested_by_principal_type: spec.requester?.[0] ?? null,
      requested_by_principal_id: spec.requester?.[1] ?? null,
      scheduled_for: null,
      funds_reserved_at: reserved,
      submitted_at: submitted,
      completed_at: done,
      created_at: spec.created,
      updated_at: updated,
    });

    if (spec.hold)
      tables.ledger_hold.push({
        id: tables.ledger_hold.length + 1,
        hold_reference: `payout:${spec.id}`,
        organisation_id: spec.org,
        currency: "KES",
        amount: String(BigInt(spec.amount) + BigInt(spec.fee)),
        status: spec.hold,
        created_at: reserved!,
        closed_at: spec.hold === "ACTIVE" ? null : done,
        expires_at: later(reserved!, 86_400),
      });

    for (const [type, result, outcome, reviewer] of spec.screening ?? [])
      tables.payout_screening.push({
        id: tables.payout_screening.length + 1,
        payout_id: spec.id,
        screening_type: type,
        vendor: "ComplyCheck",
        vendor_reference: `CC-${spec.id}-${type.slice(0, 3)}`,
        result,
        reviewed_by_principal_id: reviewer ?? null,
        review_outcome: outcome ?? null,
        checked_at: later(spec.created, 1),
      });

    for (const [approver, type, decision, comment] of spec.approvals ?? [])
      tables.payout_approval.push({
        id: tables.payout_approval.length + 1,
        payout_id: spec.id,
        payout_batch_id: null,
        maker_principal_id: spec.requester?.[1] ?? null,
        approver_principal_id: approver,
        approver_principal_type: type,
        decision,
        comment: comment ?? null,
        decided_at: later(spec.created, 600),
      });

    spec.attempts?.forEach((attempt, index) => {
      const route = ROUTES.find((row) => row.id === spec.route)!;
      const account = ACCOUNTS.find((row) => row.id === route.payout_account_id)!;
      const id = spec.id * 10 + index + 1;
      const first = attempt.events[0][4];
      const ended = ["SUCCESS", "FAILED"].includes(attempt.status);
      tables.payout_attempt.push({
        id,
        payout_id: spec.id,
        attempt_no: index + 1,
        payout_route_id: route.id,
        payout_account_id: account.id,
        payment_provider_id: account.payment_provider_id,
        rail: route.rail,
        amount: spec.amount,
        status: attempt.status,
        request_id: `PO-${spec.id}-${index + 1}`,
        provider_transaction_id: attempt.receipt ?? null,
        provider_result_code: attempt.code ?? null,
        provider_result_desc: attempt.desc ?? null,
        failure_is_final: attempt.status === "FAILED" ? (attempt.final ?? true) : null,
        recipient_name_returned: attempt.returnedName ?? null,
        provider_fee: attempt.providerFee ?? null,
        status_check_count: attempt.checks ?? 0,
        submitted_at: later(spec.created, first),
        completed_at: ended ? later(spec.created, attempt.events.at(-1)![4]) : null,
        created_at: later(spec.created, first),
      });
      for (const [from, to, source, code, after] of attempt.events)
        tables.payout_attempt_event.push({
          id: tables.payout_attempt_event.length + 1,
          payout_attempt_id: id,
          from_status: from,
          to_status: to,
          source,
          provider_result_code: code,
          detail: null,
          actor:
            source === "CALLBACK"
              ? "adapter-" + (account.payment_provider_id === 1 ? "safke" : "switch")
              : source === "STATUS_QUERY"
                ? "status-poller"
                : "payout-service",
          created_at: later(spec.created, after),
        });
      for (const [type, messageId, after, payload] of attempt.messages ?? [])
        tables.provider_payout_message.push({
          id: tables.provider_payout_message.length + 1,
          payment_provider_id: account.payment_provider_id,
          message_type: type,
          provider_message_id: messageId,
          raw_payload: payload,
          payout_attempt_id: id,
          received_at: later(spec.created, after),
          processed_at: later(spec.created, after + 1),
        });
    });

    for (const [event, status, attempts] of spec.webhooks ?? []) {
      const webhookId = tables.payout_webhook.length + 31;
      const createdAt = later(updated, 1);
      tables.payout_webhook.push({
        id: webhookId,
        organisation_id: spec.org,
        event_type: event,
        idempotency_key: `payout-${spec.id}-${event.toLowerCase()}`,
        payout_id: spec.id,
        payout_batch_id: null,
        payload: {
          event_type: event,
          payout: {
            public_id: spec.publicId,
            client_reference: spec.ref,
            status: spec.status,
            amount: spec.amount,
            currency: "KES",
            destination_masked: spec.masked,
          },
        },
        status,
        attempt_count: attempts,
        next_attempt_at: status === "FAILED" ? later(updated, 1800) : null,
        delivered_at: status === "DELIVERED" ? later(updated, 2) : null,
        created_at: createdAt,
        version: crypto.randomUUID(),
      });
      for (let attemptNo = 1; attemptNo <= attempts; attemptNo++)
        tables.payout_webhook_attempt.push({
          id: tables.payout_webhook_attempt.length + 1,
          webhook_id: webhookId,
          attempt_no: attemptNo,
          http_status: status === "DELIVERED" ? 200 : 503,
          response_ms: 1240,
          error_message: status === "DELIVERED" ? null : "Service Unavailable",
          attempted_at: later(createdAt, attemptNo * 60),
        });
    }
  }
  const completedBatch = tables.payout_batch.find((batch) => batch.id === 3)!;
  const webhookId = tables.payout_webhook.length + 31;
  const createdAt = later(completedBatch.completed_at!, 1);
  tables.payout_webhook.push({
    id: webhookId,
    organisation_id: completedBatch.organisation_id,
    event_type: "BATCH_COMPLETED",
    idempotency_key: `payout-batch-${completedBatch.id}-completed`,
    payout_id: null,
    payout_batch_id: completedBatch.id,
    payload: {
      event_type: "BATCH_COMPLETED",
      payout_batch: {
        public_id: completedBatch.public_id,
        client_batch_reference: completedBatch.client_batch_reference,
        status: completedBatch.status,
        item_count: completedBatch.item_count,
        total_amount: completedBatch.total_amount,
        currency: completedBatch.currency,
      },
    },
    status: "DELIVERED",
    attempt_count: 1,
    next_attempt_at: null,
    delivered_at: later(createdAt, 60),
    created_at: createdAt,
    version: crypto.randomUUID(),
  });
  tables.payout_webhook_attempt.push({
    id: tables.payout_webhook_attempt.length + 1,
    webhook_id: webhookId,
    attempt_no: 1,
    http_status: 200,
    response_ms: 840,
    error_message: null,
    attempted_at: later(createdAt, 60),
  });
  return tables;
}

/**
 * Beneficiaries beyond the two settlement accounts (seed-setup.ts): every destination type and
 * verification state, with their name-enquiry history (PAY-06). Appended once the settlement
 * accounts exist, so ids follow on. The `destination` stand-in follows the mock's enquiry rule:
 * a number ending 0000 is not found, 1111 is another name, anything else matches.
 */
export function addBeneficiarySeed(tables: Pick<MockTables, "beneficiary" | "name_enquiry">): void {
  const at = (hours: number) => hoursAgo(hours);
  type Spec = {
    org: number;
    type: string;
    name: string;
    destination: string;
    masked: string;
    bank?: string;
    provider?: string;
    shortcode?: string;
    accountRef?: string;
    verification: string;
    verifiedName?: string;
    settlement?: boolean;
    status?: "ACTIVE" | "DISABLED";
    why?: string;
    by: [PrincipalType, number];
    created: number;
    /** [provider, result, returned name, score, hours ago] */
    enquiries?: [string, string, string | null, number | null, number][];
  };
  const specs: Spec[] = [
    {
      org: 2,
      type: "BANK_ACCOUNT",
      name: "Baraka Hardware Ltd",
      destination: "1100998877",
      masked: "••••••8877",
      bank: "01",
      verification: "VERIFIED",
      verifiedName: "BARAKA HARDWARE LTD",
      settlement: true,
      by: ["PLATFORM_STAFF", 3],
      created: 24 * 200,
      enquiries: [["PESALINK", "MATCH", "BARAKA HARDWARE LTD", 94, 24 * 200]],
    },
    {
      org: 2,
      type: "MOBILE_MONEY",
      name: "Otieno Wekesa",
      destination: "254722334455",
      masked: "••••••4455",
      provider: "SAFKE",
      verification: "VERIFIED",
      verifiedName: "OTIENO WEKESA",
      by: ["ORGANISATION_APP", BARAKA_PAYROLL],
      created: 24 * 40,
      enquiries: [["SAFKE", "MATCH", "OTIENO WEKESA", 98, 24 * 40]],
    },
    {
      org: 1,
      type: "PAYBILL",
      name: "Kenya Power",
      destination: "888880:0042117",
      masked: "888880 · ••••2117",
      shortcode: "888880",
      accountRef: "0042117",
      verification: "UNVERIFIED",
      by: ["ORGANISATION_USER", ACME_USER],
      created: 24 * 30,
    },
    {
      org: 1,
      type: "TILL",
      name: "Kahawa Corner Cafe",
      destination: "5512345",
      masked: "5512345",
      shortcode: "5512345",
      verification: "UNVERIFIED",
      by: ["PLATFORM_STAFF", OPERATOR],
      created: 24 * 12,
    },
    {
      org: 4,
      type: "MOBILE_MONEY",
      name: "Samuel Kiptoo",
      destination: "254100221111",
      masked: "••••••1111",
      provider: "AIRTELKE",
      verification: "NAME_MISMATCH",
      by: ["PLATFORM_STAFF", OPERATOR],
      created: 24 * 5,
      enquiries: [
        ["AIRTELKE", "ERROR", null, null, 24 * 5],
        ["AIRTELKE", "PARTIAL_MATCH", "A N OTHER", 41, 24 * 4],
      ],
    },
    {
      org: 1,
      type: "PESALINK_PHONE",
      name: "Peter Njoroge",
      destination: "254722998877",
      masked: "••••••8877",
      verification: "UNVERIFIED",
      by: ["ORGANISATION_APP", ACME_ERP],
      created: 3,
    },
    {
      org: 1,
      type: "BANK_ACCOUNT",
      name: "Horizon Imports FZE",
      destination: "7788990000",
      masked: "••••••0000",
      bank: "07",
      verification: "FAILED",
      status: "DISABLED",
      why: "Confirmed sanctions hit on 12 Nov",
      by: ["PLATFORM_STAFF", APPROVER],
      created: 24 * 2,
      enquiries: [["PESALINK", "ACCOUNT_NOT_FOUND", null, null, 24 * 2]],
    },
  ];
  for (const spec of specs) {
    const id = tables.beneficiary.length + 1;
    const created = at(spec.created);
    const verified = spec.enquiries?.find((row) => row[1] === "MATCH");
    tables.beneficiary.push({
      id,
      public_id: `0193a3c1-7c00-7a10-8000-0000000000${String(id).padStart(2, "0")}`,
      merchant_id: spec.org,
      destination_type: spec.type,
      country_code: "KE",
      display_name: spec.name,
      destination: spec.destination,
      destination_masked: spec.masked,
      bank_code: spec.bank ?? null,
      mobile_provider: spec.provider ?? null,
      business_shortcode: spec.shortcode ?? null,
      business_account_ref: spec.accountRef ?? null,
      verified_name: spec.verifiedName ?? null,
      verification_status: spec.verification,
      verified_at: verified ? at(verified[4]) : null,
      is_settlement_account: spec.settlement ?? false,
      status: spec.status ?? "ACTIVE",
      status_description: spec.why ?? null,
      created_by_principal_type: spec.by[0],
      created_by_principal_id: spec.by[1],
      created_at: created,
      updated_at: spec.enquiries?.length ? at(spec.enquiries.at(-1)![4]) : created,
    });
    for (const [provider, result, returned, score, hours] of spec.enquiries ?? [])
      tables.name_enquiry.push({
        id: tables.name_enquiry.length + 1,
        beneficiary_id: id,
        provider,
        returned_name: returned,
        match_score: score,
        result,
        requested_at: at(hours),
      });
  }
}
