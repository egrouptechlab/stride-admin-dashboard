import type { MockTables } from "@/types/db";

// Collections for the seeded merchants (contract → Collections, COL-01 and COL-02). Every number,
// receipt and phone is invented. Services and paybills come from seed-setup.ts:
// service 1 ACME_SHOP (merchant 1) and 2 BARAKA_SALES (merchant 2) on paybill 1 (400200),
// service 4 PWANI_BILLS (merchant 5) on paybill 2 (400300).
// The stories: a push paid at once (also confirmed by C2B); a push that timed out and was paid by
// the fallback reference on the paybill; a push still waiting; a push the customer cancelled; a
// paybill payment matched by merchant prefix and not yet posted; and money with a mistyped
// reference, in suspense.

const PAYER = "254722334455";
const mask = (msisdn: string) => `••••••${msisdn.slice(-4)}`;
const SAFKE = "adapter-safke";
/** A time relative to when the store is seeded, so some cases are always within their SLA. */
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const SLA_MS = 24 * 3_600_000;
const deadline = (createdAt: string) => new Date(Date.parse(createdAt) + SLA_MS).toISOString();
/** daniel.kiprop and faith.njeri in DEMO_STAFF: two COOs, one who resolved cases. */
const SUPERVISOR = 7;
const AGENT = 6;

type CollectionTables = Pick<
  MockTables,
  | "payment_reference"
  | "payment_request"
  | "push_attempt"
  | "push_attempt_event"
  | "provider_c2b_message"
  | "received_payment"
  | "merchant_webhook"
  | "merchant_webhook_attempt"
  | "suspense_case"
  | "outbox_event"
>;

/** The collection records; codes pass the Damm check, and 482913859 is the spec's own example. */
export function collectionSeed(): CollectionTables {
  const tables: CollectionTables = {
    payment_reference: [
      {
        id: 1,
        reference_code: "482913859",
        collection_account_id: 1,
        organisation_id: 1,
        merchant_service_id: 1,
        merchant_bill_ref: "INV-2026-1187",
        amount_rule: "ANY",
        expected_amount: null,
        single_use: false,
        expires_at: null,
        consumed_at: null,
        status: "ACTIVE",
        status_description: null,
        created_at: "2026-11-10T07:12:00.000Z",
      },
      {
        id: 2,
        reference_code: "712044963",
        collection_account_id: 1,
        organisation_id: 2,
        merchant_service_id: 2,
        merchant_bill_ref: "BRK-POS-0091",
        amount_rule: "EXACT",
        expected_amount: "4800",
        single_use: true,
        expires_at: "2026-11-12T06:45:00.000Z",
        consumed_at: "2026-11-11T07:02:10.000Z",
        status: "CONSUMED",
        status_description: null,
        created_at: "2026-11-11T06:45:00.000Z",
      },
      {
        id: 3,
        reference_code: "309582173",
        collection_account_id: 2,
        organisation_id: 5,
        merchant_service_id: 4,
        merchant_bill_ref: "ACC-4410",
        amount_rule: "EXACT",
        expected_amount: "1850",
        single_use: true,
        expires_at: "2026-11-02T06:00:00.000Z",
        consumed_at: null,
        status: "EXPIRED",
        status_description: "Not paid before it expired",
        created_at: "2026-11-01T06:00:00.000Z",
      },
      {
        id: 4,
        reference_code: "9012345677",
        collection_account_id: 2,
        organisation_id: 5,
        merchant_service_id: 4,
        merchant_bill_ref: "ACC-5521",
        amount_rule: "MINIMUM",
        expected_amount: "500",
        single_use: false,
        expires_at: null,
        consumed_at: null,
        status: "ACTIVE",
        status_description: null,
        created_at: "2026-11-11T05:30:00.000Z",
      },
      {
        id: 5,
        reference_code: "482918",
        collection_account_id: 1,
        organisation_id: 1,
        merchant_service_id: 1,
        merchant_bill_ref: "POS-88213",
        amount_rule: "EXACT",
        expected_amount: "1200",
        single_use: true,
        expires_at: "2026-11-12T09:30:00.000Z",
        consumed_at: null,
        status: "ACTIVE",
        status_description: null,
        created_at: "2026-11-12T07:30:00.000Z",
      },
    ],
    payment_request: [
      {
        id: 1,
        public_id: "0193a2b4-7c1d-7e2f-9a10-3b4c5d6e7f80",
        organisation_id: 1,
        merchant_service_id: 1,
        merchant_transaction_id: "INV-2026-1187",
        requested_by: { type: "API_CLIENT", name: "Acme till integration" },
        collection_account_id: 1,
        payment_reference_id: 1,
        payer_msisdn: PAYER,
        payer_msisdn_masked: mask(PAYER),
        amount: "12500",
        fee_amount: "150",
        provider_charge: "90",
        psp_commission: "60",
        fee_paid_by_customer: false,
        currency: "KES",
        payment_mode: "STK_PUSH",
        description: "Invoice 1187",
        expires_at: "2026-11-10T07:42:00.000Z",
        fallback_message_ref: null,
        status: "SUCCESS",
        status_description: null,
        created_at: "2026-11-10T07:12:00.000Z",
      },
      {
        id: 2,
        public_id: "0193a2b9-1e2f-7a3b-8c4d-5e6f7a8b9c01",
        organisation_id: 2,
        merchant_service_id: 2,
        merchant_transaction_id: "BRK-POS-0091",
        requested_by: { type: "USER", name: "Baraka front desk" },
        collection_account_id: 1,
        payment_reference_id: 2,
        payer_msisdn: "254733998877",
        payer_msisdn_masked: mask("254733998877"),
        amount: "4800",
        fee_amount: "60",
        provider_charge: "35",
        psp_commission: "25",
        fee_paid_by_customer: true,
        currency: "KES",
        payment_mode: "STK_PUSH_WITH_FALLBACK",
        description: null,
        expires_at: "2026-11-12T06:45:00.000Z",
        fallback_message_ref: "SMS-77120",
        status: "SUCCESS",
        status_description: "Paid on the paybill with the fallback reference",
        created_at: "2026-11-11T06:45:00.000Z",
      },
      {
        id: 3,
        public_id: "0193a2c1-3d4e-7f5a-8b6c-7d8e9f0a1b23",
        organisation_id: 1,
        merchant_service_id: 1,
        merchant_transaction_id: "ACME-POS-88213",
        requested_by: { type: "API_CLIENT", name: "Acme till integration" },
        collection_account_id: 1,
        payment_reference_id: 5,
        payer_msisdn: "254711445566",
        payer_msisdn_masked: mask("254711445566"),
        amount: "1200",
        fee_amount: "15",
        provider_charge: "10",
        psp_commission: "5",
        fee_paid_by_customer: false,
        currency: "KES",
        payment_mode: "STK_PUSH_WITH_FALLBACK",
        description: null,
        expires_at: "2026-11-12T09:30:00.000Z",
        fallback_message_ref: null,
        status: "PENDING",
        status_description: "Waiting for the customer to enter their PIN",
        created_at: "2026-11-12T07:30:00.000Z",
      },
      {
        id: 4,
        public_id: "0193a2c6-8f9a-7b0c-9d1e-2f3a4b5c6d78",
        organisation_id: 5,
        merchant_service_id: 4,
        merchant_transaction_id: "PWANI-ACC-5521",
        requested_by: { type: "API_CLIENT", name: "Pwani billing" },
        collection_account_id: 2,
        payment_reference_id: null,
        payer_msisdn: "254720556677",
        payer_msisdn_masked: mask("254720556677"),
        amount: "3400",
        fee_amount: "40",
        provider_charge: "25",
        psp_commission: "15",
        fee_paid_by_customer: false,
        currency: "KES",
        payment_mode: "STK_PUSH",
        description: "Water bill October",
        expires_at: "2026-11-11T11:30:00.000Z",
        fallback_message_ref: null,
        status: "FAILED",
        status_description: "Request cancelled by user",
        created_at: "2026-11-11T11:00:00.000Z",
      },
      {
        id: 5,
        public_id: "0193a2d0-1a2b-7c3d-8e4f-5a6b7c8d9e88",
        organisation_id: 2,
        merchant_service_id: 2,
        merchant_transaction_id: "BRK-POS-0102",
        requested_by: { type: "USER", name: "Baraka front desk" },
        collection_account_id: 4,
        payment_reference_id: null,
        payer_msisdn: "254733551199",
        payer_msisdn_masked: mask("254733551199"),
        amount: "2200",
        fee_amount: "30",
        provider_charge: "18",
        psp_commission: "12",
        fee_paid_by_customer: false,
        currency: "KES",
        payment_mode: "STK_PUSH",
        description: null,
        expires_at: "2026-11-12T05:30:00.000Z",
        fallback_message_ref: null,
        status: "EXPIRED",
        status_description: "The customer didn't answer the prompt",
        created_at: "2026-11-12T05:00:00.000Z",
      },
    ],
    push_attempt: [
      attempt(
        5,
        5,
        "2200",
        "AIRTEL-12112026-0800-E5",
        "TIMEOUT",
        "2026-11-12T05:00:01.000Z",
        "TIMED_OUT",
        "Subscriber did not respond"
      ),
      attempt(
        1,
        1,
        "12500",
        "ws_CO_10112026101200A1",
        "0",
        "2026-11-10T07:12:01.000Z",
        "SUCCESS",
        "The service request is processed successfully."
      ),
      attempt(
        2,
        2,
        "4860",
        "ws_CO_11112026094500B2",
        "1037",
        "2026-11-11T06:45:01.000Z",
        "TIMED_OUT",
        "DS timeout user cannot be reached"
      ),
      {
        ...attempt(
          3,
          3,
          "1200",
          "ws_CO_12112026103000C3",
          null,
          "2026-11-12T07:30:01.000Z",
          "SENT",
          null
        ),
        next_status_check_at: "2026-11-12T07:31:01.000Z",
      },
      attempt(
        4,
        4,
        "3400",
        "ws_CO_11112026140000D4",
        "1032",
        "2026-11-11T11:00:01.000Z",
        "CANCELLED_BY_USER",
        "Request cancelled by user"
      ),
    ],
    push_attempt_event: [
      event(
        12,
        5,
        null,
        "CREATED",
        "API",
        null,
        null,
        "psp-collection",
        "2026-11-12T05:00:00.000Z"
      ),
      event(
        13,
        5,
        "CREATED",
        "SENT",
        "SYSTEM",
        null,
        null,
        "adapter-airtelke",
        "2026-11-12T05:00:01.000Z"
      ),
      event(
        14,
        5,
        "SENT",
        "TIMED_OUT",
        "POLLER",
        "TIMEOUT",
        { ResultDesc: "Subscriber did not respond" },
        "status-checker",
        "2026-11-12T05:02:01.000Z"
      ),
      event(1, 1, null, "CREATED", "API", null, null, "psp-collection", "2026-11-10T07:12:00.000Z"),
      event(2, 1, "CREATED", "SENT", "SYSTEM", null, null, SAFKE, "2026-11-10T07:12:01.000Z"),
      event(
        3,
        1,
        "SENT",
        "SUCCESS",
        "CALLBACK",
        "0",
        {
          MpesaReceiptNumber: "SJK3L9XQ2P",
          ResultDesc: "The service request is processed successfully.",
        },
        SAFKE,
        "2026-11-10T07:13:04.000Z"
      ),
      event(4, 2, null, "CREATED", "API", null, null, "psp-collection", "2026-11-11T06:45:00.000Z"),
      event(5, 2, "CREATED", "SENT", "SYSTEM", null, null, SAFKE, "2026-11-11T06:45:01.000Z"),
      event(
        6,
        2,
        "SENT",
        "TIMED_OUT",
        "POLLER",
        "1037",
        { ResultDesc: "DS timeout user cannot be reached", fallback_sms: "SMS-77120" },
        "status-checker",
        "2026-11-11T06:48:35.000Z"
      ),
      event(7, 3, null, "CREATED", "API", null, null, "psp-collection", "2026-11-12T07:30:00.000Z"),
      event(8, 3, "CREATED", "SENT", "SYSTEM", null, null, SAFKE, "2026-11-12T07:30:01.000Z"),
      event(9, 4, null, "CREATED", "API", null, null, "psp-collection", "2026-11-11T11:00:00.000Z"),
      event(10, 4, "CREATED", "SENT", "SYSTEM", null, null, SAFKE, "2026-11-11T11:00:01.000Z"),
      event(
        11,
        4,
        "SENT",
        "CANCELLED_BY_USER",
        "CALLBACK",
        "1032",
        { ResultDesc: "Request cancelled by user" },
        SAFKE,
        "2026-11-11T11:00:19.000Z"
      ),
    ],
    provider_c2b_message: [
      message(
        1,
        1,
        "CONFIRMATION",
        "SJK3L9XQ2P",
        "12500",
        null,
        PAYER,
        "2026-11-10T07:13:04.000Z",
        "PUSH_RECEIPT",
        1,
        1,
        "ACCEPTED",
        null
      ),
      message(
        2,
        1,
        "VALIDATION",
        "SJK5N8WQ3R",
        "4860",
        "712 044 963",
        "254733998877",
        "2026-11-11T07:02:09.000Z",
        "GENERATED_REFERENCE",
        2,
        2,
        "ACCEPTED",
        null
      ),
      message(
        3,
        1,
        "CONFIRMATION",
        "SJK5N8WQ3R",
        "4860",
        "712 044 963",
        "254733998877",
        "2026-11-11T07:02:10.000Z",
        "GENERATED_REFERENCE",
        2,
        2,
        "ACCEPTED",
        null
      ),
      message(
        4,
        2,
        "CONFIRMATION",
        "SJK6P2XY4T",
        "2600",
        "PWANI#ACC5521",
        "254720556677",
        "2026-11-12T06:30:00.000Z",
        "MERCHANT_PREFIX",
        4,
        null,
        "ACCEPTED",
        null
      ),
      message(
        5,
        1,
        "VALIDATION",
        "SJK4M2RT7Q",
        "3000",
        "48291385",
        "254711002233",
        "2026-11-11T05:02:43.000Z",
        "NONE",
        null,
        null,
        "SUSPENSE",
        "UNKNOWN_REFERENCE"
      ),
      message(
        6,
        1,
        "CONFIRMATION",
        "SJK4M2RT7Q",
        "3000",
        "48291385",
        "254711002233",
        "2026-11-11T05:02:44.000Z",
        "NONE",
        null,
        null,
        "SUSPENSE",
        "UNKNOWN_REFERENCE"
      ),
      // A paybill payment with cents: the ledger takes whole units, so it never became a payment.
      message(
        7,
        1,
        "CONFIRMATION",
        "SJKA1B2C3D",
        "1500.50",
        "ACME#INV77",
        "254799001122",
        hoursAgo(2),
        "MERCHANT_PREFIX",
        1,
        null,
        "SUSPENSE",
        "FRACTIONAL_AMOUNT"
      ),
      message(
        8,
        1,
        "CONFIRMATION",
        "SJK7Q4ZA5B",
        "2000",
        "BARAKAA 1180",
        "254722110099",
        hoursAgo(5),
        "NONE",
        null,
        null,
        "SUSPENSE",
        "UNKNOWN_MERCHANT"
      ),
      message(
        9,
        2,
        "CONFIRMATION",
        "SJK8R5ZB6C",
        "750",
        "9012345678",
        "254733221100",
        "2026-11-10T12:20:00.000Z",
        "NONE",
        null,
        null,
        "SUSPENSE",
        "INVALID_CHECK_DIGIT"
      ),
      message(
        10,
        1,
        "CONFIRMATION",
        "SJK9S6ZC7D",
        "2000",
        "ACME 50",
        "254744332211",
        "2026-11-09T11:30:00.000Z",
        "NONE",
        null,
        null,
        "SUSPENSE",
        "UNKNOWN_MERCHANT"
      ),
    ],
    received_payment: [
      {
        ...payment(
          8812,
          "0193a2b5-2a3b-7c4d-8e5f-6a7b8c9d0e11",
          1,
          "SJK3L9XQ2P",
          PAYER,
          "12500",
          "150",
          "2026-11-10T07:13:04.000Z"
        ),
        push_attempt_id: 1,
        organisation_id: 1,
        merchant_service_id: 1,
        allocation_method: "PUSH",
        merchant_bill_ref: "INV-2026-1187",
        status: "ALLOCATED",
        allocated_at: "2026-11-10T07:13:04.000Z",
        ledger_entry_id: 70412,
        ledger_posted_at: "2026-11-10T07:13:06.000Z",
      },
      {
        ...payment(
          8813,
          "0193a2b7-4c5d-7e6f-9a0b-1c2d3e4f5a22",
          1,
          "SJK4M2RT7Q",
          "254711002233",
          "3000",
          "0",
          "2026-11-11T05:02:44.000Z"
        ),
        provider_c2b_message_id: 6,
        status: "SUSPENSE",
        status_description: "No reference 48291385 on paybill 400200",
        ledger_entry_id: 70418,
        ledger_posted_at: "2026-11-11T05:02:46.000Z",
      },
      {
        ...payment(
          8814,
          "0193a2ba-5d6e-7f8a-9b0c-2d3e4f5a6b33",
          1,
          "SJK5N8WQ3R",
          "254733998877",
          "4860",
          "60",
          "2026-11-11T07:02:10.000Z"
        ),
        provider_c2b_message_id: 3,
        organisation_id: 2,
        merchant_service_id: 2,
        allocation_method: "GENERATED_REFERENCE",
        merchant_bill_ref: "BRK-POS-0091",
        status: "ALLOCATED",
        allocated_at: "2026-11-11T07:02:10.000Z",
        ledger_entry_id: 70421,
        ledger_posted_at: "2026-11-11T07:02:12.000Z",
      },
      {
        ...payment(
          8815,
          "0193a2cb-6e7f-7a8b-9c0d-3e4f5a6b7c44",
          2,
          "SJK6P2XY4T",
          "254720556677",
          "2600",
          "30",
          "2026-11-12T06:30:00.000Z"
        ),
        provider_c2b_message_id: 4,
        organisation_id: 5,
        merchant_service_id: 4,
        allocation_method: "MERCHANT_PREFIX",
        merchant_bill_ref: "ACC5521",
        status: "ALLOCATED",
        allocated_at: "2026-11-12T06:30:00.000Z",
      },
      {
        ...payment(
          8816,
          "0193a2cd-7f8a-7b9c-8d0e-4f5a6b7c8d55",
          1,
          "SJK7Q4ZA5B",
          "254722110099",
          "2000",
          "0",
          hoursAgo(5)
        ),
        provider_c2b_message_id: 8,
        status: "SUSPENSE",
        status_description: "No merchant prefix matched BARAKAA",
        ledger_entry_id: 70440,
        ledger_posted_at: hoursAgo(5),
      },
      {
        ...payment(
          8817,
          "0193a2ce-8a9b-7c0d-9e1f-5a6b7c8d9e66",
          2,
          "SJK8R5ZB6C",
          "254733221100",
          "750",
          "0",
          "2026-11-10T12:20:00.000Z"
        ),
        provider_c2b_message_id: 9,
        status: "SUSPENSE",
        status_description: "Reference fails the check digit",
        ledger_entry_id: 70409,
        ledger_posted_at: "2026-11-10T12:20:02.000Z",
      },
      {
        ...payment(
          8818,
          "0193a2cf-9b0c-7d1e-8f2a-6b7c8d9e0f77",
          1,
          "SJK9S6ZC7D",
          "254744332211",
          "2000",
          "30",
          "2026-11-09T11:30:00.000Z"
        ),
        provider_c2b_message_id: 10,
        organisation_id: 1,
        merchant_service_id: 1,
        allocation_method: "MANUAL",
        merchant_bill_ref: "INV50",
        status: "ALLOCATED",
        allocated_at: "2026-11-09T13:02:00.000Z",
        ledger_entry_id: 70398,
        ledger_posted_at: "2026-11-09T13:02:02.000Z",
      },
    ],
    merchant_webhook: [
      {
        id: 1,
        organisation_id: 1,
        event_type: "PAYMENT_SUCCESS",
        idempotency_key: "whk_acme_inv1187",
        received_payment_id: 8812,
        payment_request_id: 1,
        payload: {
          amount: "12500",
          receipt: "SJK3L9XQ2P",
          merchant_transaction_id: "INV-2026-1187",
        },
        next_attempt_at: null,
        status: "DELIVERED",
        status_description: null,
        attempt_count: 1,
        created_at: "2026-11-10T07:13:05.000Z",
        updated_at: "2026-11-10T07:13:05.000Z",
      },
      {
        id: 2,
        organisation_id: 5,
        event_type: "PAYMENT_FAILED",
        idempotency_key: "whk_pwani_acc5521_f",
        received_payment_id: null,
        payment_request_id: 4,
        payload: { reason: "Request cancelled by user", merchant_transaction_id: "PWANI-ACC-5521" },
        next_attempt_at: "2026-11-12T08:00:00.000Z",
        status: "FAILED",
        status_description: "HTTP 503 from merchant",
        attempt_count: 3,
        created_at: "2026-11-11T11:00:20.000Z",
        updated_at: "2026-11-12T07:30:00.000Z",
      },
      {
        id: 3,
        organisation_id: 5,
        event_type: "PAYMENT_SUCCESS",
        idempotency_key: "whk_pwani_sjk6p2xy4t",
        received_payment_id: 8815,
        payment_request_id: null,
        payload: { amount: "2600", receipt: "SJK6P2XY4T", bill_ref: "ACC5521" },
        next_attempt_at: "2026-11-12T06:31:00.000Z",
        status: "PENDING",
        status_description: null,
        attempt_count: 0,
        created_at: "2026-11-12T06:30:01.000Z",
        updated_at: "2026-11-12T06:30:01.000Z",
      },
      {
        id: 4,
        organisation_id: 5,
        event_type: "REFERENCE_EXPIRED",
        idempotency_key: "whk_pwani_ref309582173",
        received_payment_id: null,
        payment_request_id: null,
        payload: {
          reference: "309582173",
          merchant_bill_ref: "ACC-4410",
          expired_at: "2026-11-02T06:00:00Z",
        },
        next_attempt_at: null,
        status: "DEAD",
        status_description: "Gave up after 8 attempts: connection timed out",
        attempt_count: 8,
        created_at: "2026-11-02T06:00:05.000Z",
        updated_at: "2026-11-03T06:00:05.000Z",
      },
      {
        id: 5,
        organisation_id: 1,
        event_type: "SUSPENSE_ALLOCATED",
        idempotency_key: "whk_suspense_5",
        received_payment_id: 8818,
        payment_request_id: null,
        payload: { amount: "2000", receipt: "SJK9S6ZC7D", suspense_case: 5 },
        next_attempt_at: null,
        status: "DEAD",
        status_description: "Gave up after 8 attempts: HTTP 404 from merchant",
        attempt_count: 8,
        created_at: "2026-11-09T13:02:01.000Z",
        updated_at: "2026-11-10T13:02:01.000Z",
      },
    ],
    merchant_webhook_attempt: [
      webhookAttempt(1, 1, 1, 200, 140, null, "2026-11-10T07:13:06.000Z"),
      webhookAttempt(2, 2, 1, 503, 1240, "Service Unavailable", "2026-11-11T11:00:21.000Z"),
      webhookAttempt(3, 2, 2, 503, 1180, "Service Unavailable", "2026-11-11T11:05:21.000Z"),
      webhookAttempt(4, 2, 3, 503, 1310, "Service Unavailable", "2026-11-12T07:30:00.000Z"),
      ...Array.from({ length: 8 }, (_, n) =>
        webhookAttempt(
          5 + n,
          4,
          n + 1,
          null,
          10_000,
          "Connection timed out",
          new Date(Date.parse("2026-11-02T06:00:06.000Z") + n * 3 * 3_600_000).toISOString()
        )
      ),
      ...Array.from({ length: 8 }, (_, n) =>
        webhookAttempt(
          13 + n,
          5,
          n + 1,
          404,
          95,
          "Not Found",
          new Date(Date.parse("2026-11-09T13:02:02.000Z") + n * 3 * 3_600_000).toISOString()
        )
      ),
    ],
    outbox_event: [
      outbox(
        1,
        "push.requested",
        "payment_request",
        1,
        "PUBLISHED",
        null,
        "2026-11-10T07:12:00.000Z"
      ),
      outbox(
        2,
        "payment.received",
        "received_payment",
        8812,
        "PUBLISHED",
        null,
        "2026-11-10T07:13:04.000Z"
      ),
      outbox(3, "payment.received", "received_payment", 8815, "PENDING", null, hoursAgo(5)),
      outbox(4, "push.requested", "payment_request", 3, "PENDING", null, hoursAgo(3)),
      outbox(
        5,
        "suspense.allocated",
        "suspense_case",
        5,
        "FAILED",
        "Ledger timed out; retrying",
        "2026-11-09T13:02:01.000Z"
      ),
    ],
    suspense_case: [
      suspenseCase(1, {
        received_payment_id: 8813,
        reason_code: "UNKNOWN_REFERENCE",
        created_at: "2026-11-11T05:02:45.000Z",
      }),
      suspenseCase(2, {
        provider_c2b_message_id: 7,
        reason_code: "FRACTIONAL_AMOUNT",
        created_at: hoursAgo(2),
      }),
      suspenseCase(3, {
        received_payment_id: 8816,
        reason_code: "UNKNOWN_MERCHANT",
        created_at: hoursAgo(5),
        status: "IN_REVIEW",
        taken_by: AGENT,
        status_description: "Customer says it was for Baraka order 1180; checking with Baraka",
      }),
      suspenseCase(4, {
        received_payment_id: 8817,
        reason_code: "INVALID_CHECK_DIGIT",
        created_at: "2026-11-10T12:20:01.000Z",
        status: "REVERSAL_PENDING",
        taken_by: AGENT,
        reversal_payout_reference: "po_01HZXB7R1F2Q",
        status_description: "No merchant claims it; reverse to the customer",
      }),
      suspenseCase(5, {
        received_payment_id: 8818,
        reason_code: "UNKNOWN_MERCHANT",
        created_at: "2026-11-09T11:30:01.000Z",
        status: "CLOSED",
        taken_by: AGENT,
        resolution: "ALLOCATED_TO_MERCHANT",
        resolved_by: SUPERVISOR,
        resolved_at: "2026-11-09T13:02:00.000Z",
        status_description: "Customer confirmed by phone it was for Acme invoice 50",
      }),
    ],
  };
  const history = collectionHistory();
  tables.payment_request.push(...history.payment_request);
  tables.push_attempt.push(...history.push_attempt);
  tables.push_attempt_event.push(...history.push_attempt_event);
  tables.received_payment.push(...history.received_payment);
  return tables;
}

/**
 * STK pushes over the last eight weeks on paybills 400300 (M-Pesa) and 500100 (Airtel), so the
 * dashboard's trends, rates, time to pay and previous-period comparison (COL-08) have a history.
 * Dated from now; every paid one is allocated and posted, so the queues are unchanged.
 */
function collectionHistory(): Pick<
  CollectionTables,
  "payment_request" | "push_attempt" | "push_attempt_event" | "received_payment"
> {
  const AMOUNTS = ["1500", "4200", "850", "12000", "2600", "7300", "25000", "3100"];
  const FEES = ["23", "63", "13", "180", "39", "110", "375", "47"];
  const OUTCOMES: Record<number, [string, string, string | null]> = {
    // pattern → push attempt status, request status, provider result code
    0: ["TIMED_OUT", "EXPIRED", "TIMEOUT"],
    3: ["CANCELLED_BY_USER", "FAILED", "1032"],
    7: ["FAILED", "FAILED", "1"],
  };
  const tables = {
    payment_request: [] as MockTables["payment_request"],
    push_attempt: [] as MockTables["push_attempt"],
    push_attempt_event: [] as MockTables["push_attempt_event"],
    received_payment: [] as MockTables["received_payment"],
  };
  let id = 9000;
  for (let day = 1; day <= 58; day++)
    for (let index = 0; index < (day % 3) + 1; index++) {
      id += 1;
      const n = id - 9000;
      const merchant = n % 2 === 0 ? 1 : 2;
      const paybill = n % 5 === 0 ? 4 : 2;
      const amount = AMOUNTS[n % AMOUNTS.length];
      const fee = FEES[n % FEES.length];
      const [attemptStatus, requestStatus, code] = OUTCOMES[n % 10] ?? ["SUCCESS", "SUCCESS", "0"];
      const created = hoursAgo(24 * day + index * 3 + (n % 5));
      const sent = new Date(Date.parse(created) + 1000).toISOString();
      const payer = `2547${String(10000000 + n * 7919).slice(-8)}`;
      const hex = n.toString(16).padStart(12, "0");
      tables.payment_request.push({
        id,
        public_id: `0193a5c0-1a2b-7c3d-8e4f-${hex}`,
        organisation_id: merchant,
        merchant_service_id: merchant,
        // Zero-padded so no id is a substring of another (HIST-ACME-10 vs HIST-ACME-100), which
        // would otherwise make a `search` filter match more than the one intended row.
        merchant_transaction_id: `HIST-${merchant === 1 ? "ACME" : "BARAKA"}-${String(n).padStart(4, "0")}`,
        requested_by: {
          type: "API_CLIENT",
          name: merchant === 1 ? "Acme till integration" : "Baraka shop integration",
        },
        collection_account_id: paybill,
        payment_reference_id: null,
        payer_msisdn: payer,
        payer_msisdn_masked: mask(payer),
        amount,
        fee_amount: fee,
        provider_charge: String(Math.floor((Number(fee) * 3) / 5)),
        psp_commission: String(Number(fee) - Math.floor((Number(fee) * 3) / 5)),
        fee_paid_by_customer: false,
        currency: "KES",
        payment_mode: "STK_PUSH",
        description: null,
        expires_at: new Date(Date.parse(created) + 1_800_000).toISOString(),
        fallback_message_ref: null,
        status: requestStatus,
        status_description: null,
        created_at: created,
      });
      tables.push_attempt.push(
        attempt(id, id, amount, `HIST-PUSH-${n}`, code, sent, attemptStatus, null)
      );
      const received = new Date(Date.parse(sent) + (8 + ((n * 13) % 90)) * 1000).toISOString();
      // Sent, then how it ended: paid when the money arrived, otherwise when the provider said so.
      const ended =
        attemptStatus === "SUCCESS"
          ? received
          : new Date(
              Date.parse(sent) + (attemptStatus === "TIMED_OUT" ? 60 : 20) * 1000
            ).toISOString();
      tables.push_attempt_event.push(
        event(id * 10, id, "CREATED", "SENT", "API", null, null, SAFKE, sent),
        event(id * 10 + 1, id, "SENT", attemptStatus, "CALLBACK", code, null, SAFKE, ended)
      );
      if (attemptStatus !== "SUCCESS") continue;
      tables.received_payment.push({
        ...payment(
          id * 10,
          `0193a5c4-2b3c-7d4e-9f5a-${hex}`,
          paybill,
          `SKH${n}P${day}Q`,
          payer,
          amount,
          fee,
          received
        ),
        push_attempt_id: id,
        organisation_id: merchant,
        merchant_service_id: merchant,
        allocation_method: "PUSH",
        merchant_bill_ref: null,
        status: "ALLOCATED",
        allocated_at: received,
        ledger_entry_id: 900000 + n,
        ledger_posted_at: new Date(Date.parse(received) + 2000).toISOString(),
      });
    }
  return tables;
}

function attempt(
  id: number,
  requestId: number,
  amount: string,
  providerRequestId: string,
  resultCode: string | null,
  sentAt: string,
  status: string,
  description: string | null
): MockTables["push_attempt"][number] {
  return {
    id,
    payment_request_id: requestId,
    attempt_no: 1,
    amount,
    provider_request_id: providerRequestId,
    provider_result_code: resultCode,
    sent_at: sentAt,
    next_status_check_at: null,
    status,
    status_description: description,
  };
}

function event(
  id: number,
  attemptId: number,
  from: string | null,
  to: string,
  source: string,
  resultCode: string | null,
  detail: Record<string, unknown> | null,
  actor: string,
  at: string
): MockTables["push_attempt_event"][number] {
  return {
    id,
    push_attempt_id: attemptId,
    from_status: from,
    to_status: to,
    source,
    provider_result_code: resultCode,
    detail,
    actor,
    created_at: at,
  };
}

function message(
  id: number,
  paybill: number,
  stage: string,
  receipt: string,
  amount: string,
  billRef: string | null,
  payer: string,
  at: string,
  matchMethod: string,
  serviceId: number | null,
  referenceId: number | null,
  decision: string,
  reason: string | null
): MockTables["provider_c2b_message"][number] {
  return {
    id,
    collection_account_id: paybill,
    stage,
    provider_transaction_id: receipt,
    raw_amount: amount,
    currency: "KES",
    bill_ref_raw: billRef,
    payer_msisdn: payer,
    payer_msisdn_masked: mask(payer),
    provider_time: at,
    raw_payload: {
      TransactionType: "Pay Bill",
      TransID: receipt,
      TransAmount: amount,
      BusinessShortCode: paybill === 1 ? "400200" : "400300",
      BillRefNumber: billRef ?? "",
      MSISDN: mask(payer),
    },
    match_method: matchMethod,
    matched_service_id: serviceId,
    matched_reference_id: referenceId,
    decision,
    reason_code: reason,
    created_at: at,
  };
}

function payment(
  id: number,
  publicId: string,
  paybill: number,
  receipt: string,
  payer: string,
  amount: string,
  fee: string,
  receivedAt: string
): MockTables["received_payment"][number] {
  return {
    id,
    public_id: publicId,
    push_attempt_id: null,
    provider_c2b_message_id: null,
    collection_account_id: paybill,
    provider_transaction_id: receipt,
    organisation_id: null,
    merchant_service_id: null,
    allocation_method: null,
    merchant_bill_ref: null,
    payer_msisdn: payer,
    payer_msisdn_masked: mask(payer),
    amount,
    fee_amount: fee,
    currency: "KES",
    status: "ALLOCATED",
    status_description: null,
    received_at: receivedAt,
    allocated_at: null,
    ledger_entry_id: null,
    ledger_posted_at: null,
  };
}

function suspenseCase(
  id: number,
  fields: Partial<MockTables["suspense_case"][number]> & { reason_code: string; created_at: string }
): MockTables["suspense_case"][number] {
  return {
    id,
    received_payment_id: null,
    provider_c2b_message_id: null,
    taken_by: null,
    resolution: null,
    resolved_by: null,
    resolved_at: null,
    reversal_payout_reference: null,
    status: "OPEN",
    status_description: null,
    sla_deadline_at: deadline(fields.created_at),
    updated_at: fields.resolved_at ?? fields.created_at,
    ...fields,
  };
}

function webhookAttempt(
  id: number,
  webhookId: number,
  attemptNo: number,
  httpStatus: number | null,
  responseMs: number | null,
  error: string | null,
  at: string
): MockTables["merchant_webhook_attempt"][number] {
  return {
    id,
    merchant_webhook_id: webhookId,
    attempt_no: attemptNo,
    http_status: httpStatus,
    response_ms: responseMs,
    error_message: error,
    created_at: at,
  };
}

function outbox(
  id: number,
  eventType: string,
  aggregateType: string,
  aggregateId: number,
  status: string,
  description: string | null,
  at: string
): MockTables["outbox_event"][number] {
  return {
    id,
    event_type: eventType,
    aggregate_type: aggregateType,
    aggregate_id: aggregateId,
    status,
    status_description: description,
    created_at: at,
  };
}
