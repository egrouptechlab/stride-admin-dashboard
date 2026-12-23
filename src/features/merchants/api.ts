import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema, createPaginatedSchema } from "@/lib/api/contracts";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { withSessionApi } from "@/lib/api/session-api";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { eatDayToUtcRange } from "@/lib/time";
import type {
  BoardColumn,
  CheckView,
  DocumentView,
  MerchantListQuery,
  MerchantOptions,
  MerchantPage,
  MerchantProfile,
  MerchantSummary,
} from "./model";

const nullable = z.string().nullable();
const option = z.object({ code: z.string(), name: z.string() });
const optionsSchema = z.object({
  countries: z.array(option),
  organisation_types: z.array(option),
  address_types: z.array(option),
  relationships: z.array(option),
  id_types: z.array(option),
  document_types: z.object({ organisation: z.array(option), person: z.array(option) }),
});
const actor = z.object({ id: z.number(), name: z.string(), at: z.string() }).nullable();
const summarySchema = z.object({
  id: z.number(),
  legal_name: z.string(),
  trading_name: z.string(),
  registration_number: nullable,
  country_code: z.string(),
  merchant_code: nullable,
  status: z.string(),
  kyb_status: z.string(),
  stage: z.string(),
  effective_status: z.string(),
  features: z.array(z.object({ feature: z.string(), status: z.string() })),
  document_count: z.number(),
  // identity sends these on every row; older BFF builds may not, so the table shows "—".
  organisation_type: nullable.optional(),
  documents_awaiting_review: z.number().optional(),
  people_count: z.number().optional(),
  user_count: z.number().optional(),
  created_by: actor.optional(),
  created_at: z.string(),
  updated_at: z.string(),
});
const documentSchema = z.object({
  id: z.number(),
  owner_type: z.enum(["ORGANISATION", "PERSON"]),
  person_id: z.number().nullable(),
  owner_name: z.string(),
  document_type: z.string(),
  document_number: nullable,
  mime_type: z.string(),
  file_size_bytes: z.number(),
  status: z.string(),
  status_description: nullable,
  uploaded_by: nullable,
  reviewed_by: nullable,
  reviewed_at: nullable,
  created_at: z.string(),
  updated_at: z.string(),
});
const checkSchema = z.object({
  id: z.number(),
  subject_type: z.enum(["ORGANISATION", "PERSON", "DOCUMENT"]),
  subject_id: z.number(),
  subject_name: z.string(),
  provider: z.string(),
  result: z.string(),
  note: nullable,
  checked_by: nullable,
  created_at: z.string(),
});
const profileSchema = summarySchema.extend({
  organisation_type: z.string(),
  tax_number: nullable,
  email: nullable,
  phone_number: nullable,
  website: nullable,
  status_description: nullable,
  kyb_status_description: nullable,
  kyb_decided_by: actor,
  created_by: actor,
  addresses: z.array(
    z.object({
      address_type: z.string(),
      address_line1: z.string(),
      address_line2: nullable,
      city: z.string(),
      region: nullable,
      postal_code: nullable,
      country_code: z.string(),
    })
  ),
  people: z.array(
    z.object({
      link_id: z.number(),
      person_id: z.number(),
      relationship: z.string(),
      position_title: nullable,
      first_name: z.string(),
      middle_name: nullable,
      last_name: z.string(),
      id_type: nullable,
      id_number: nullable,
      phone_number: nullable,
      email: nullable,
    })
  ),
  features: z.array(
    z.object({
      feature: z.enum(["COLLECTION", "PAYOUT"]),
      status: z.string(),
      status_description: nullable,
      synced: z.boolean(),
    })
  ),
  documents: z.array(documentSchema),
  checks: z.array(checkSchema),
});

/** Any write's reply: the record it returns is mapped by the caller when it needs it. */
const writeSchema = createEnvelopeSchema(z.unknown());
export type MerchantWriteReply = z.infer<typeof writeSchema>;

const syncResultSchema = z.object({
  organisation_id: z.number(),
  results: z.record(z.string(), z.string()),
});

const toSummary = (row: z.infer<typeof summarySchema>): MerchantSummary => ({
  id: row.id,
  legalName: row.legal_name,
  tradingName: row.trading_name,
  registrationNumber: row.registration_number,
  countryCode: row.country_code,
  merchantCode: row.merchant_code,
  status: row.status,
  kybStatus: row.kyb_status,
  stage: row.stage,
  effectiveStatus: row.effective_status,
  features: row.features,
  documentCount: row.document_count,
  organisationType: row.organisation_type ?? null,
  documentsAwaitingReview: row.documents_awaiting_review ?? null,
  peopleCount: row.people_count ?? null,
  userCount: row.user_count ?? null,
  createdBy: row.created_by ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toDocument = (row: z.infer<typeof documentSchema>): DocumentView => ({
  id: row.id,
  ownerType: row.owner_type,
  personId: row.person_id,
  ownerName: row.owner_name,
  documentType: row.document_type,
  documentNumber: row.document_number,
  mimeType: row.mime_type,
  fileSizeBytes: row.file_size_bytes,
  status: row.status,
  statusDescription: row.status_description,
  uploadedBy: row.uploaded_by,
  reviewedBy: row.reviewed_by,
  reviewedAt: row.reviewed_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toCheck = (row: z.infer<typeof checkSchema>): CheckView => ({
  id: row.id,
  subjectType: row.subject_type,
  subjectId: row.subject_id,
  subjectName: row.subject_name,
  provider: row.provider,
  result: row.result,
  note: row.note,
  checkedBy: row.checked_by,
  createdAt: row.created_at,
});

export function toProfile(row: z.infer<typeof profileSchema>): MerchantProfile {
  return {
    ...toSummary(row),
    organisationType: row.organisation_type,
    taxNumber: row.tax_number,
    email: row.email,
    phone: row.phone_number,
    website: row.website,
    statusDescription: row.status_description,
    kybStatusDescription: row.kyb_status_description,
    kybDecidedBy: row.kyb_decided_by,
    createdBy: row.created_by,
    addresses: row.addresses.map((address) => ({
      addressType: address.address_type,
      addressLine1: address.address_line1,
      addressLine2: address.address_line2,
      city: address.city,
      region: address.region,
      postalCode: address.postal_code,
      countryCode: address.country_code,
    })),
    people: row.people.map((person) => ({
      linkId: person.link_id,
      personId: person.person_id,
      relationship: person.relationship,
      positionTitle: person.position_title,
      name: [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(" "),
      firstName: person.first_name,
      middleName: person.middle_name,
      lastName: person.last_name,
      idType: person.id_type,
      idNumber: person.id_number,
      phone: person.phone_number,
      email: person.email,
    })),
    features: row.features.map((feature) => ({
      feature: feature.feature,
      status: feature.status,
      statusDescription: feature.status_description,
      synced: feature.synced,
    })),
    documents: row.documents.map(toDocument),
    checks: row.checks.map(toCheck),
  };
}

type Body = Record<string, unknown>;

/** Typed client for `/merchants` (contract → Onboarding — /merchants). */
export function createMerchantsApi(client: ApiClient, token: string) {
  const get = <T extends z.ZodType>(
    path: string,
    routeTemplate: ApiRouteTemplate,
    schema: T,
    query?: Record<string, string | number | undefined>
  ) =>
    client.request(
      { method: "GET", path, routeTemplate, token, query },
      createEnvelopeSchema(z.union([schema, z.null()]))
    );
  const write = (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    routeTemplate: ApiRouteTemplate,
    idempotencyKey: string,
    body?: Body
  ) => client.request({ method, path, routeTemplate, token, body, idempotencyKey }, writeSchema);
  const at = (id: number) => `/merchants/${id}`;
  const listQuery = (query: MerchantListQuery) => {
    const range =
      query.fromDay || query.toDay
        ? eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay)
        : undefined;
    return {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
      search: query.search?.trim() || undefined,
      stage: query.stage || undefined,
      kyb_status: query.kybStatus || undefined,
      country_code: query.countryCode || undefined,
      feature: query.feature || undefined,
      from: range?.from,
      to: range?.to,
    };
  };

  return {
    async options(): Promise<MerchantOptions> {
      const reply = await get("/merchants/options", "/merchants/options", optionsSchema);
      if (!reply.success || !reply.data) throw new Error(reply.message);
      const data = reply.data;
      return {
        countries: data.countries,
        organisationTypes: data.organisation_types,
        addressTypes: data.address_types,
        relationships: data.relationships,
        idTypes: data.id_types,
        documentTypes: data.document_types,
      };
    },
    async list(query: MerchantListQuery): Promise<MerchantPage> {
      const reply = await get(
        "/merchants",
        "/merchants",
        createPaginatedSchema(summarySchema).extend({ totals: z.record(z.string(), z.number()) }),
        listQuery(query)
      );
      if (!reply.success || !reply.data) throw new Error(reply.message);
      return { ...reply.data, items: reply.data.items.map(toSummary) };
    },
    async board(query: Pick<MerchantListQuery, "search" | "countryCode">): Promise<BoardColumn[]> {
      const reply = await get(
        "/merchants/board",
        "/merchants/board",
        z.object({
          stages: z.array(
            z.object({ stage: z.string(), total: z.number(), items: z.array(summarySchema) })
          ),
        }),
        { search: query.search?.trim() || undefined, country_code: query.countryCode || undefined }
      );
      if (!reply.success || !reply.data) throw new Error(reply.message);
      return reply.data.stages.map((column) => ({ ...column, items: column.items.map(toSummary) }));
    },
    async profile(id: number): Promise<MerchantProfile | null> {
      const reply = await get(at(id), "/merchants/:id", profileSchema);
      return reply.success && reply.data ? toProfile(reply.data) : null;
    },
    async fileLink(id: number, documentId: number) {
      const reply = await get(
        `${at(id)}/documents/${documentId}/file`,
        "/merchants/:id/documents/:docId/file",
        z.object({ url: z.string() })
      );
      return reply.success && reply.data ? reply.data.url : null;
    },
    capture: (body: Body, key: string) => write("POST", "/merchants", "/merchants", key, body),
    update: (id: number, body: Body, key: string) =>
      write("PATCH", at(id), "/merchants/:id", key, body),
    saveAddress: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/addresses`, "/merchants/:id/addresses", key, body),
    addPerson: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/people`, "/merchants/:id/people", key, body),
    removePerson: (id: number, linkId: number, key: string) =>
      write("DELETE", `${at(id)}/people/${linkId}`, "/merchants/:id/people/:linkId", key),
    upload: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/documents`, "/merchants/:id/documents", key, body),
    review: (id: number, documentId: number, body: Body, key: string) =>
      write(
        "POST",
        `${at(id)}/documents/${documentId}/review`,
        "/merchants/:id/documents/:docId/review",
        key,
        body
      ),
    check: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/checks`, "/merchants/:id/checks", key, body),
    decideKyb: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/kyb`, "/merchants/:id/kyb", key, body),
    resync: (id: number, key: string) =>
      client.request(
        {
          method: "POST",
          path: `${at(id)}/resync`,
          routeTemplate: "/merchants/:id/resync",
          token,
          idempotencyKey: key,
        },
        createEnvelopeSchema(z.union([syncResultSchema, z.null()]))
      ),
    feature: (id: number, body: Body, key: string) =>
      write("POST", `${at(id)}/features`, "/merchants/:id/features", key, body),
  };
}

/** Bound to the signed-in user, for pages. */
export const merchantsApi = {
  options: async () => (await withSessionApi(createMerchantsApi)).options(),
  list: async (query: MerchantListQuery) => (await withSessionApi(createMerchantsApi)).list(query),
  board: async (query: Pick<MerchantListQuery, "search" | "countryCode">) =>
    (await withSessionApi(createMerchantsApi)).board(query),
  profile: async (id: number) => (await withSessionApi(createMerchantsApi)).profile(id),
};
