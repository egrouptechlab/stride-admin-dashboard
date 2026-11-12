import type { MockTables, OrganisationProduct } from "@/types/db";

// Invented merchants at every onboarding stage (spec ONB-01), with their addresses, people,
// documents, checks and the audit rows that say who captured and who approved them (KYB history
// lives in the audit log; contract → Onboarding). Staff ids match DEMO_STAFF in seed.ts:
// 3 brian.otieno (officer), 4 achieng.odera and 5 kevin.mutua (approvers).

const OFFICER = 3;
const APPROVER = 4;
const SECOND_APPROVER = 5;

/** A one-page PDF reading "Sample document - invented mock data", for previews. */
export const SAMPLE_PDF_BASE64 =
  "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA2MTIgNzkyXSAvQ29udGVudHMgNCAwIFIgL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgNSAwIFIgPj4gPj4gPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCA2NyA+PgpzdHJlYW0KQlQgL0YxIDE4IFRmIDcyIDcyMCBUZCAoU2FtcGxlIGRvY3VtZW50IC0gaW52ZW50ZWQgbW9jayBkYXRhKSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCjUgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1OCAwMDAwMCBuIAowMDAwMDAwMTE1IDAwMDAwIG4gCjAwMDAwMDAyNDEgMDAwMDAgbiAKMDAwMDAwMDM1OCAwMDAwMCBuIAp0cmFpbGVyCjw8IC9TaXplIDYgL1Jvb3QgMSAwIFIgPj4Kc3RhcnR4cmVmCjQyOAolJUVPRgo=";

type Kyb = "PENDING" | "ACTIVE" | "REJECTED";
type Feature = { code: OrganisationProduct["product_code"]; live: boolean };

interface MerchantSeed {
  legal: string;
  trading: string;
  code: string | null;
  registration: string;
  tax: string;
  created: string;
  createdBy: number;
  kyb: Kyb;
  kybNote?: string;
  decidedBy?: number;
  decided?: string;
  features: Feature[];
  director: [first: string, last: string, idNumber: string, phone: string];
  /** Documents: [type, status]; organisation documents unless the type is NATIONAL_ID. */
  documents: [string, "UPLOADED" | "ACCEPTED" | "REJECTED"][];
  /** Latest check on the organisation, if any. */
  check?: "PASS" | "FAIL" | "REVIEW" | "ERROR";
}

const MERCHANTS: readonly MerchantSeed[] = [
  {
    legal: "Acme Traders Limited",
    trading: "Acme Traders",
    code: "ACME",
    registration: "PVT-2019-001234",
    tax: "P051234567X",
    created: "2026-03-10T09:00:00.000Z",
    createdBy: OFFICER,
    kyb: "ACTIVE",
    decidedBy: APPROVER,
    decided: "2026-03-12T09:00:00.000Z",
    features: [
      { code: "PSP_COLLECTION", live: true },
      { code: "PSP_PAYOUT", live: true },
    ],
    director: ["Mwangi", "Karanja", "23456781", "254720100001"],
    documents: [
      ["CERTIFICATE_OF_INCORPORATION", "ACCEPTED"],
      ["CR12", "ACCEPTED"],
      ["NATIONAL_ID", "ACCEPTED"],
    ],
    check: "PASS",
  },
  {
    legal: "Baraka Hardware Limited",
    trading: "Baraka Hardware",
    code: "BARAKA",
    registration: "PVT-2020-004417",
    tax: "P051234568Y",
    created: "2026-04-11T09:00:00.000Z",
    createdBy: OFFICER,
    kyb: "ACTIVE",
    decidedBy: SECOND_APPROVER,
    decided: "2026-04-14T09:00:00.000Z",
    features: [
      { code: "PSP_COLLECTION", live: true },
      { code: "PSP_PAYOUT", live: true },
    ],
    director: ["Halima", "Abdi", "24567812", "254720100002"],
    documents: [
      ["CERTIFICATE_OF_INCORPORATION", "ACCEPTED"],
      ["CR12", "ACCEPTED"],
    ],
    check: "PASS",
  },
  {
    legal: "Jua Kali Solar Company Limited",
    trading: "Jua Kali Solar",
    code: "JUAKALI",
    registration: "PVT-2021-008802",
    tax: "P051234569Z",
    created: "2026-05-12T09:00:00.000Z",
    createdBy: OFFICER,
    kyb: "ACTIVE",
    decidedBy: APPROVER,
    decided: "2026-05-15T09:00:00.000Z",
    features: [{ code: "PSP_COLLECTION", live: false }],
    director: ["Otieno", "Ouma", "25678123", "254720100003"],
    documents: [
      ["CERTIFICATE_OF_INCORPORATION", "ACCEPTED"],
      ["KRA_PIN_CERTIFICATE", "ACCEPTED"],
    ],
    check: "PASS",
  },
  {
    legal: "Mama Mboga Fresh Limited",
    trading: "Mama Mboga Fresh",
    code: "MBOGA",
    registration: "PVT-2018-000391",
    tax: "P051234570A",
    created: "2026-06-13T09:00:00.000Z",
    createdBy: OFFICER,
    kyb: "ACTIVE",
    decidedBy: SECOND_APPROVER,
    decided: "2026-06-16T09:00:00.000Z",
    features: [{ code: "PSP_PAYOUT", live: true }],
    director: ["Wairimu", "Njoroge", "26781234", "254720100004"],
    documents: [
      ["CERTIFICATE_OF_INCORPORATION", "ACCEPTED"],
      ["BUSINESS_PERMIT", "ACCEPTED"],
    ],
    check: "PASS",
  },
  {
    legal: "Pwani Water Services Limited",
    trading: "Pwani Water",
    code: "PWANI",
    registration: "PVT-2022-010550",
    tax: "P051234571B",
    created: "2026-07-14T09:00:00.000Z",
    createdBy: OFFICER,
    kyb: "ACTIVE",
    decidedBy: APPROVER,
    decided: "2026-07-17T09:00:00.000Z",
    features: [{ code: "PSP_COLLECTION", live: true }],
    director: ["Bakari", "Salim", "27812345", "254720100005"],
    documents: [
      ["CERTIFICATE_OF_INCORPORATION", "ACCEPTED"],
      ["CR12", "ACCEPTED"],
    ],
    check: "PASS",
  },
  {
    legal: "Tausi Pharmacy Limited",
    trading: "Tausi Pharmacy",
    code: null,
    registration: "PVT-2026-021178",
    tax: "P051234572C",
    created: "2026-11-02T09:00:00.000Z",
    createdBy: OFFICER,
    kyb: "PENDING",
    features: [],
    director: ["Neema", "Mollel", "28123456", "254720100006"],
    documents: [],
  },
  {
    legal: "Simba Logistics Limited",
    trading: "Simba Logistics",
    code: null,
    registration: "PVT-2026-019944",
    tax: "P051234573D",
    created: "2026-10-20T09:00:00.000Z",
    createdBy: OFFICER,
    kyb: "REJECTED",
    kybNote: "The registry name doesn't match the certificate of incorporation",
    decidedBy: APPROVER,
    decided: "2026-10-24T09:00:00.000Z",
    features: [],
    director: ["Juma", "Mfinanga", "29234567", "254720100007"],
    documents: [["CERTIFICATE_OF_INCORPORATION", "REJECTED"]],
    check: "FAIL",
  },
  {
    // Captured by an approver: Achieng can't decide its KYB (maker-checker), Kevin can.
    legal: "Zawadi Crafts Limited",
    trading: "Zawadi Crafts",
    code: null,
    registration: "PVT-2026-022310",
    tax: "P051234574E",
    created: "2026-11-05T09:00:00.000Z",
    createdBy: APPROVER,
    kyb: "PENDING",
    features: [],
    director: ["Amani", "Kibet", "30345678", "254720100008"],
    documents: [
      ["CERTIFICATE_OF_INCORPORATION", "ACCEPTED"],
      ["CR12", "ACCEPTED"],
      ["NATIONAL_ID", "ACCEPTED"],
    ],
    check: "PASS",
  },
  {
    // Not ready: one document still to review and a check needing review.
    legal: "Kilele Coffee Exporters Limited",
    trading: "Kilele Coffee",
    code: null,
    registration: "PVT-2026-020871",
    tax: "P051234575F",
    created: "2026-11-08T09:00:00.000Z",
    createdBy: OFFICER,
    kyb: "PENDING",
    features: [],
    director: ["Chebet", "Ruto", "31456789", "254720100009"],
    documents: [
      ["CERTIFICATE_OF_INCORPORATION", "ACCEPTED"],
      ["CR12", "UPLOADED"],
    ],
    check: "REVIEW",
  },
];

const tracked = (id: number, at: string) => ({
  id,
  is_deleted: false,
  created_at: at,
  updated_at: at,
});
const addDays = (iso: string, days: number) =>
  new Date(Date.parse(iso) + days * 86_400_000).toISOString();

export type MerchantSeedTables = Pick<
  MockTables,
  | "organisation"
  | "organisation_address"
  | "organisation_person"
  | "organisation_product"
  | "kyc_document"
  | "kyc_check"
  | "person"
  | "audit_log"
>;

/** The merchant tables; person ids start at 101 and audit ids at 101 to stay clear of staff rows. */
export function merchantSeed(): MerchantSeedTables & { files: [string, string][] } {
  const tables: MerchantSeedTables = {
    organisation: [],
    organisation_address: [],
    organisation_person: [],
    organisation_product: [],
    kyc_document: [],
    kyc_check: [],
    person: [],
    audit_log: [],
  };
  const files: [string, string][] = [];
  const audit = (
    at: string,
    user: number,
    organisationId: number,
    action: string,
    newValues: Record<string, unknown> | null = null
  ) =>
    tables.audit_log.push({
      id: 101 + tables.audit_log.length,
      user_account_id: user,
      api_client_id: null,
      organisation_id: organisationId,
      channel: "BACK_OFFICE",
      action,
      entity_type: "organisation",
      entity_id: organisationId,
      old_values: null,
      new_values: newValues,
      ip_address: "10.0.4.17",
      user_agent: "Mozilla/5.0 (X11; Linux x86_64)",
      created_at: at,
    });

  MERCHANTS.forEach((merchant, index) => {
    const id = index + 1;
    const decidedAt = merchant.decided ?? merchant.created;
    const updated = merchant.decided ?? merchant.created;
    tables.organisation.push({
      ...tracked(id, merchant.created),
      updated_at: updated,
      legal_name: merchant.legal,
      trading_name: merchant.trading,
      organisation_type: "PRIVATE_COMPANY",
      registration_number: merchant.registration,
      tax_number: merchant.tax,
      email: `accounts@${merchant.trading.toLowerCase().replace(/[^a-z]+/g, "")}.example`,
      phone_number: `2547201${String(id).padStart(5, "0")}`,
      website: null,
      country_code: "KE",
      status: merchant.kyb === "ACTIVE" ? "ACTIVE" : "PENDING",
      status_description: null,
      merchant_code: merchant.code,
    });
    tables.organisation_address.push({
      ...tracked(id, merchant.created),
      organisation_id: id,
      address_type: "REGISTERED",
      address_line1: `${10 + id} Moi Avenue`,
      address_line2: null,
      city: "Nairobi",
      region: "Nairobi",
      postal_code: "00100",
      country_code: "KE",
    });
    const [first, last, idNumber, phone] = merchant.director;
    const personId = 100 + id;
    tables.person.push({
      ...tracked(personId, merchant.created),
      first_name: first,
      middle_name: null,
      last_name: last,
      phone_number: phone,
      email: `${first}.${last}@mail.example`.toLowerCase(),
      id_type: "NATIONAL_ID",
      id_number: idNumber,
    });
    tables.organisation_person.push({
      ...tracked(id, merchant.created),
      organisation_id: id,
      person_id: personId,
      relationship: "DIRECTOR",
      position_title: "Managing director",
    });
    tables.organisation_product.push({
      ...tracked(tables.organisation_product.length + 1, merchant.created),
      updated_at: decidedAt,
      organisation_id: id,
      product_code: "psp",
      product_role: "MERCHANT",
      status: merchant.kyb,
      status_description: merchant.kybNote ?? null,
      synced_at: null,
      service_live: false,
    });
    audit(merchant.created, merchant.createdBy, id, "MERCHANT_CREATED", {
      legal_name: merchant.legal,
      registration_number: merchant.registration,
    });
    merchant.documents.forEach(([type, status], docIndex) => {
      const docId = tables.kyc_document.length + 1;
      const uploaded = addDays(merchant.created, docIndex === 0 ? 0 : 1);
      const fileUrl = `mock://kyc/${id}/${docId}.pdf`;
      files.push([fileUrl, SAMPLE_PDF_BASE64]);
      tables.kyc_document.push({
        ...tracked(docId, uploaded),
        updated_at: status === "UPLOADED" ? uploaded : addDays(uploaded, 1),
        organisation_id: id,
        person_id: type === "NATIONAL_ID" ? personId : null,
        document_type: type,
        document_number: `${type.slice(0, 3)}-${merchant.registration.slice(-6)}`,
        file_url: fileUrl,
        mime_type: "application/pdf",
        file_size_bytes: 182_334 + docId * 1_024,
        reviewed_at: status === "UPLOADED" ? null : addDays(uploaded, 1),
        status,
        status_description:
          status === "REJECTED" ? "The name on the certificate doesn't match the registry" : null,
      });
      audit(uploaded, merchant.createdBy, id, "DOCUMENT_UPLOADED", {
        document_id: docId,
        document_type: type,
      });
      if (status !== "UPLOADED")
        audit(
          addDays(uploaded, 1),
          merchant.createdBy === OFFICER ? OFFICER : SECOND_APPROVER,
          id,
          "DOCUMENT_REVIEWED",
          {
            document_id: docId,
            status,
          }
        );
    });
    if (merchant.check)
      tables.kyc_check.push({
        ...tracked(tables.kyc_check.length + 1, addDays(merchant.created, 1)),
        kyc_document_id: null,
        person_id: null,
        organisation_id: id,
        provider: "BUSINESS_REGISTRY",
        result: merchant.check,
        merchant_id: id,
      });
    if (merchant.decidedBy && merchant.decided)
      audit(
        merchant.decided,
        merchant.decidedBy,
        id,
        merchant.kyb === "REJECTED" ? "KYB_REJECTED" : "KYB_APPROVED",
        {
          kyb_status: merchant.kyb,
          ...(merchant.kybNote ? { reason: merchant.kybNote } : {}),
        }
      );
    merchant.features.forEach((feature) => {
      const at = addDays(decidedAt, 1);
      tables.organisation_product.push({
        ...tracked(tables.organisation_product.length + 1, at),
        organisation_id: id,
        product_code: feature.code,
        product_role: "MERCHANT",
        status: "ACTIVE",
        status_description: null,
        synced_at: at,
        service_live: feature.live,
      });
      audit(at, APPROVER, id, "FEATURE_ENABLED", { feature: feature.code });
    });
  });
  return { ...tables, files };
}
