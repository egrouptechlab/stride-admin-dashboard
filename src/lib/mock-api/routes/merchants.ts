import { z } from "zod";
import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { toE164Digits } from "../../phone";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  isCurrentVersion,
  newestFirst,
  nowIso,
  pageOf,
  pageParams,
  refused,
  writeAudit,
  type FieldProblem,
} from "../core";
import {
  FEATURE_PRODUCTS,
  STAGES,
  auditActor,
  documentActor,
  documentsOf,
  effectiveStatus,
  featureRows,
  isSynced,
  latestChecks,
  pspRow,
  stageOf,
  subjectOf,
  type FeatureName,
} from "../merchant-state";
import { type ApiEnvelope } from "@/types/api";
import type { KycCheck, KycDocument, MockStore, Organisation, Person } from "@/types/db";

// Onboarding (spec ONB-01 to ONB-06; contract → Onboarding — /merchants).

/** Reference lists the BFF serves from the config server and identity (contract → options). */
export const MERCHANT_OPTIONS = {
  countries: [
    { code: "KE", name: "Kenya" },
    { code: "UG", name: "Uganda" },
    { code: "TZ", name: "Tanzania" },
    { code: "RW", name: "Rwanda" },
  ],
  organisation_types: [
    { code: "PRIVATE_COMPANY", name: "Private limited company" },
    { code: "PUBLIC_COMPANY", name: "Public company" },
    { code: "SOLE_PROPRIETORSHIP", name: "Sole proprietorship" },
    { code: "PARTNERSHIP", name: "Partnership" },
    { code: "NGO", name: "Non-governmental organisation" },
  ],
  address_types: [
    { code: "REGISTERED", name: "Registered office" },
    { code: "OPERATING", name: "Operating address" },
    { code: "POSTAL", name: "Postal address" },
  ],
  relationships: [
    { code: "DIRECTOR", name: "Director" },
    { code: "BENEFICIAL_OWNER", name: "Beneficial owner" },
    { code: "SIGNATORY", name: "Signatory" },
    { code: "CONTACT", name: "Contact person" },
  ],
  id_types: [
    { code: "NATIONAL_ID", name: "National ID" },
    { code: "PASSPORT", name: "Passport" },
    { code: "ALIEN_ID", name: "Alien ID" },
  ],
  document_types: {
    organisation: [
      { code: "CERTIFICATE_OF_INCORPORATION", name: "Certificate of incorporation" },
      { code: "CR12", name: "CR12 (directors and shareholders)" },
      { code: "KRA_PIN_CERTIFICATE", name: "KRA PIN certificate" },
      { code: "BUSINESS_PERMIT", name: "Business permit" },
      { code: "BANK_LETTER", name: "Bank letter" },
      { code: "MEMORANDUM_AND_ARTICLES", name: "Memorandum and articles" },
    ],
    person: [
      { code: "NATIONAL_ID", name: "National ID" },
      { code: "PASSPORT", name: "Passport" },
      { code: "KRA_PIN_CERTIFICATE", name: "KRA PIN certificate" },
    ],
  },
} as const;

const codes = (list: readonly { code: string }[]) => list.map((item) => item.code);
const ALLOWED_FILES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const LIST_KEYS = new Set([
  "page",
  "pageSize",
  "stage",
  "kyb_status",
  "country_code",
  "from",
  "to",
  "search",
]);
/** How long the mock's services take to pick up a new feature (rule 4: not instant). */
export const FEATURE_SYNC_MS = 4_000;

const text = (max: number) => z.string().trim().max(max, `At most ${max} characters`);
const required = (max: number) => text(max).min(1, "Required");
const optional = (max: number) =>
  text(max)
    .nullish()
    .transform((value) => value || null);
const reason = z.string().trim().min(3, "At least 3 characters").max(255, "At most 255 characters");

const addressInput = z.strictObject({
  address_type: z.enum(codes(MERCHANT_OPTIONS.address_types) as [string, ...string[]]),
  address_line1: required(150),
  address_line2: optional(150),
  city: required(80),
  region: optional(80),
  postal_code: optional(20),
  country_code: z.string(),
});
const personInput = z.strictObject({
  relationship: z.enum(codes(MERCHANT_OPTIONS.relationships) as [string, ...string[]]),
  position_title: optional(80),
  first_name: required(80),
  middle_name: optional(80),
  last_name: required(80),
  id_type: z.enum(codes(MERCHANT_OPTIONS.id_types) as [string, ...string[]]).nullish(),
  id_number: optional(40),
  phone_number: optional(20),
  email: optional(254),
});
const organisationFields = {
  legal_name: required(150),
  trading_name: required(150),
  organisation_type: z.enum(codes(MERCHANT_OPTIONS.organisation_types) as [string, ...string[]]),
  registration_number: required(40),
  tax_number: optional(20),
  email: optional(254),
  phone_number: optional(20),
  website: optional(255),
  country_code: z.string(),
};
const captureInput = z.strictObject({
  ...organisationFields,
  addresses: z.array(addressInput).max(3).default([]),
  people: z.array(personInput).max(20),
});
const updateInput = z.strictObject({
  ...Object.fromEntries(
    Object.entries(organisationFields).map(([key, schema]) => [key, schema.optional()])
  ),
  updated_at: z.string(),
});

/** A Zod failure as field problems, or `UNKNOWN_FIELD`. */
function problems(error: z.ZodError): ApiEnvelope<unknown> {
  if (error.issues.some((issue) => issue.code === "unrecognized_keys"))
    return refused(422, "UNKNOWN_FIELD", "This request has a field the route doesn't accept");
  return invalid(
    error.issues.map((issue) => ({
      field: issue.path.map(String).join("."),
      message: issue.message,
    }))
  );
}

const isCountry = (code: string) =>
  MERCHANT_OPTIONS.countries.some((country) => country.code === code);
const normaliseId = (value: string | null) =>
  value ? value.replace(/\s+/g, "").toUpperCase() : null;

/** Email lower-case and valid, phone as E.164 digits, website http(s): or the field problems. */
function contacts(
  input: { email?: string | null; phone_number?: string | null; website?: string | null },
  prefix = ""
) {
  const errors: FieldProblem[] = [];
  const email = input.email ? input.email.toLowerCase() : null;
  if (email && !z.email().safeParse(email).success)
    errors.push({ field: `${prefix}email`, message: "Enter a valid email address" });
  const phone = input.phone_number ? toE164Digits(input.phone_number) : null;
  if (input.phone_number && !phone)
    errors.push({ field: `${prefix}phone_number`, message: "Enter a valid phone number" });
  if (input.website && !/^https?:\/\/[^\s]+\.[^\s]+$/.test(input.website))
    errors.push({ field: `${prefix}website`, message: "Start with https://" });
  return { email, phone: phone ?? null, errors };
}

function personName(person: Person) {
  return [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(" ");
}

function documentView(store: MockStore, organisation: Organisation, doc: KycDocument) {
  const owner = doc.person_id ? store.person.find((row) => row.id === doc.person_id) : undefined;
  return {
    id: doc.id,
    owner_type: doc.person_id ? "PERSON" : "ORGANISATION",
    person_id: doc.person_id,
    owner_name: owner ? personName(owner) : organisation.trading_name,
    document_type: doc.document_type,
    document_number: doc.document_number,
    mime_type: doc.mime_type,
    file_size_bytes: doc.file_size_bytes,
    status: doc.status,
    status_description: doc.status_description,
    uploaded_by: documentActor(store, doc.id, "DOCUMENT_UPLOADED"),
    reviewed_by: documentActor(store, doc.id, "DOCUMENT_REVIEWED"),
    reviewed_at: doc.reviewed_at,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
  };
}

function checkView(store: MockStore, organisation: Organisation, check: KycCheck) {
  const subject = subjectOf(check);
  const name =
    subject.type === "ORGANISATION"
      ? organisation.trading_name
      : subject.type === "PERSON"
        ? personName(store.person.find((row) => row.id === subject.id)!)
        : (store.kyc_document.find((row) => row.id === subject.id)?.document_type ?? "Document");
  const by = store.audit_log
    .filter((row) => row.action === "CHECK_RECORDED" && row.new_values?.check_id === check.id)
    .at(-1);
  const account = by ? store.user_account.find((row) => row.id === by.user_account_id) : undefined;
  const person = account ? store.person.find((row) => row.id === account.person_id) : undefined;
  return {
    id: check.id,
    subject_type: subject.type,
    subject_id: subject.id,
    subject_name: name,
    provider: check.provider,
    result: check.result,
    note: (by?.new_values?.note as string | undefined) ?? null,
    checked_by: person ? `${person.first_name} ${person.last_name}` : null,
    created_at: check.created_at,
  };
}

function summary(store: MockStore, organisation: Organisation, now: number) {
  return {
    id: organisation.id,
    legal_name: organisation.legal_name,
    trading_name: organisation.trading_name,
    registration_number: organisation.registration_number,
    country_code: organisation.country_code,
    merchant_code: organisation.merchant_code,
    status: organisation.status,
    kyb_status: pspRow(store, organisation.id)?.status ?? "PENDING",
    stage: stageOf(store, organisation, now),
    effective_status: effectiveStatus(store, organisation),
    features: featureRows(store, organisation.id).map((row) => ({
      feature: row.product_code === "PSP_COLLECTION" ? "COLLECTION" : "PAYOUT",
      status: row.status,
    })),
    document_count: documentsOf(store, organisation.id).length,
    created_at: organisation.created_at,
    updated_at: organisation.updated_at,
  };
}

function profileOf(store: MockStore, organisation: Organisation, now = Date.now()) {
  const psp = pspRow(store, organisation.id);
  return {
    ...summary(store, organisation, now),
    organisation_type: organisation.organisation_type,
    tax_number: organisation.tax_number,
    email: organisation.email,
    phone_number: organisation.phone_number,
    website: organisation.website,
    status_description: organisation.status_description,
    kyb_status_description: psp?.status_description ?? null,
    kyb_decided_by: auditActor(store, organisation.id, ["KYB_APPROVED", "KYB_REJECTED"]),
    created_by: auditActor(store, organisation.id, ["MERCHANT_CREATED"]),
    addresses: store.organisation_address
      .filter((row) => row.organisation_id === organisation.id && !row.is_deleted)
      .map(
        ({
          address_type,
          address_line1,
          address_line2,
          city,
          region,
          postal_code,
          country_code,
        }) => ({
          address_type,
          address_line1,
          address_line2,
          city,
          region,
          postal_code,
          country_code,
        })
      ),
    people: store.organisation_person
      .filter((row) => row.organisation_id === organisation.id && !row.is_deleted)
      .map((link) => {
        const person = store.person.find((row) => row.id === link.person_id)!;
        return {
          link_id: link.id,
          person_id: person.id,
          relationship: link.relationship,
          position_title: link.position_title,
          first_name: person.first_name,
          middle_name: person.middle_name,
          last_name: person.last_name,
          id_type: person.id_type ?? null,
          id_number: person.id_number ?? null,
          phone_number: person.phone_number,
          email: person.email,
        };
      }),
    features: featureRows(store, organisation.id).map((row) => ({
      feature: row.product_code === "PSP_COLLECTION" ? "COLLECTION" : "PAYOUT",
      status: row.status,
      status_description: row.status_description,
      synced: isSynced(row, now),
    })),
    documents: documentsOf(store, organisation.id).map((doc) =>
      documentView(store, organisation, doc)
    ),
    checks: store.kyc_check
      .filter((check) => check.merchant_id === organisation.id && !check.is_deleted)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
      .map((check) => checkView(store, organisation, check)),
  };
}

const nextId = (rows: readonly { id: number }[]) => Math.max(0, ...rows.map((row) => row.id)) + 1;

/** Finds a person known by ID document, phone or email (spec ONB-03), or creates one. */
function findOrCreatePerson(
  store: MockStore,
  input: z.infer<typeof personInput>,
  email: string | null,
  phone: string | null
): Person {
  const idNumber = normaliseId(input.id_number);
  const known = store.person.find(
    (person) =>
      !person.is_deleted &&
      ((idNumber &&
        person.id_number === idNumber &&
        (person.id_type ?? null) === (input.id_type ?? null)) ||
        (phone && person.phone_number === phone) ||
        (email && person.email === email))
  );
  if (known) return known;
  const now = nowIso();
  const person: Person = {
    id: nextId(store.person),
    first_name: input.first_name,
    middle_name: input.middle_name,
    last_name: input.last_name,
    phone_number: phone,
    email,
    id_type: input.id_type ?? null,
    id_number: idNumber,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  };
  store.person.push(person);
  return person;
}

const audit = (
  ctx: MockContext,
  organisationId: number,
  action: string,
  newValues: Record<string, unknown> | null = null,
  oldValues: Record<string, unknown> | null = null
) =>
  writeAudit(ctx.store, {
    user_account_id: ctx.userId,
    organisation_id: organisationId,
    action,
    entity_type: "organisation",
    entity_id: organisationId,
    new_values: newValues,
    old_values: oldValues,
  });

export function handleMerchants(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, grants } = ctx;
  if (parts[0] !== "merchants") return undefined;
  if (!hasPermission(grants, P.merchantView)) return envelope(403);
  const can = (code: string) => hasPermission(grants, code);
  const once = (write: () => ApiEnvelope<unknown>) =>
    idempotent(
      store,
      ctx.userId,
      request.idempotencyKey,
      { path: ctx.url.pathname, body: request.body },
      write
    );

  if (parts.length === 1) {
    if (request.method === "GET") return list(ctx);
    if (request.method === "POST")
      return can(P.merchantEdit) ? once(() => capture(ctx)) : envelope(403);
    return envelope(422);
  }
  if (parts[1] === "options" && parts.length === 2)
    return request.method === "GET" ? envelope(200, MERCHANT_OPTIONS) : envelope(422);
  if (parts[1] === "board" && parts.length === 2)
    return request.method === "GET" ? board(ctx) : envelope(422);

  const organisation = store.organisation.find(
    (row) => row.id === Number(parts[1]) && !row.is_deleted
  );
  if (!organisation || !pspRow(store, organisation.id)) return envelope(404);
  const area = parts[2];
  const method = request.method;

  if (parts.length === 2) {
    if (method === "GET") return envelope(200, profileOf(store, organisation));
    if (method === "PATCH")
      return can(P.merchantEdit) ? once(() => update(ctx, organisation)) : envelope(403);
    return envelope(422);
  }
  if (area === "addresses" && parts.length === 3 && method === "POST")
    return can(P.merchantEdit) ? once(() => saveAddress(ctx, organisation)) : envelope(403);
  if (area === "people" && parts.length === 3 && method === "POST")
    return can(P.merchantEdit) ? once(() => addPerson(ctx, organisation)) : envelope(403);
  if (area === "people" && parts.length === 4 && method === "DELETE")
    return can(P.merchantEdit)
      ? once(() => removePerson(ctx, organisation, Number(parts[3])))
      : envelope(403);
  if (area === "documents" && parts.length === 3 && method === "POST")
    return can(P.merchantEdit) ? once(() => upload(ctx, organisation)) : envelope(403);
  if (area === "documents" && parts.length === 5) {
    const doc = documentsOf(store, organisation.id).find((row) => row.id === Number(parts[3]));
    if (!doc) return envelope(404);
    if (parts[4] === "file" && method === "GET") return file(ctx, doc);
    if (parts[4] === "review" && method === "POST")
      return can(P.kybReview) ? once(() => review(ctx, organisation, doc)) : envelope(403);
    return envelope(422);
  }
  if (area === "checks" && parts.length === 3 && method === "POST")
    return can(P.kybReview) ? once(() => recordCheck(ctx, organisation)) : envelope(403);
  if (area === "kyb" && parts.length === 3 && method === "POST")
    return can(P.kybApprove) ? once(() => decideKyb(ctx, organisation)) : envelope(403);
  if (area === "features" && parts.length === 3 && method === "POST")
    return can(P.featureManage) ? once(() => changeFeature(ctx, organisation)) : envelope(403);
  return envelope(422);
}

function filtered(ctx: MockContext, now: number) {
  const { store, query } = ctx;
  const search = query.get("search")?.trim().toLowerCase();
  const from = query.get("from") ? Date.parse(query.get("from")!) : null;
  const to = query.get("to") ? Date.parse(query.get("to")!) : null;
  if (Number.isNaN(from) || Number.isNaN(to)) return undefined;
  return store.organisation
    .filter((row) => !row.is_deleted && pspRow(store, row.id))
    .map((row) => summary(store, row, now))
    .filter((row) => !query.get("stage") || row.stage === query.get("stage"))
    .filter((row) => !query.get("kyb_status") || row.kyb_status === query.get("kyb_status"))
    .filter((row) => !query.get("country_code") || row.country_code === query.get("country_code"))
    .filter((row) => from === null || Date.parse(row.created_at) >= from)
    .filter((row) => to === null || Date.parse(row.created_at) < to)
    .filter(
      (row) =>
        !search ||
        [
          row.legal_name,
          row.trading_name,
          row.registration_number ?? "",
          row.merchant_code ?? "",
        ].some((value) => value.toLowerCase().includes(search))
    )
    .sort(newestFirst);
}

function list(ctx: MockContext): ApiEnvelope<unknown> {
  const paging = pageParams(ctx.query);
  if (!paging || [...ctx.query.keys()].some((key) => !LIST_KEYS.has(key))) return envelope(422);
  const rows = filtered(ctx, Date.now());
  return rows ? envelope(200, pageOf(rows, paging.page, paging.pageSize)) : envelope(422);
}

function board(ctx: MockContext): ApiEnvelope<unknown> {
  const rows = filtered(ctx, Date.now());
  if (!rows) return envelope(422);
  return envelope(200, {
    stages: STAGES.map((stage) => {
      const items = rows.filter((row) => row.stage === stage);
      return { stage, total: items.length, items: items.slice(0, 20) };
    }),
  });
}

function capture(ctx: MockContext): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = captureInput.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const errors: FieldProblem[] = [];
  if (!isCountry(input.country_code))
    errors.push({ field: "country_code", message: "Choose a country from the list" });
  const org = contacts(input);
  errors.push(...org.errors);
  if (!input.people.length) errors.push({ field: "people", message: "Add at least one person" });
  const types = input.addresses.map((address) => address.address_type);
  if (new Set(types).size !== types.length)
    errors.push({ field: "addresses", message: "One address of each type at most" });
  input.addresses.forEach((address, index) => {
    if (!isCountry(address.country_code))
      errors.push({
        field: `addresses.${index}.country_code`,
        message: "Choose a country from the list",
      });
  });
  const people = input.people.map((person, index) => {
    const checked = contacts(person, `people.${index}.`);
    errors.push(...checked.errors);
    return { person, ...checked };
  });
  if (errors.length) return invalid(errors);

  const registration = input.registration_number.toUpperCase();
  const existing = store.organisation.find(
    (row) =>
      !row.is_deleted &&
      row.country_code === input.country_code &&
      row.registration_number?.toUpperCase() === registration
  );
  if (existing)
    return envelope(422, { id: existing.id }, `${existing.legal_name} is already captured`, {
      errorCode: "DUPLICATE",
      errors: [{ field: "registration_number", message: "Already captured" }],
    });

  const now = nowIso();
  const organisation: Organisation = {
    id: nextId(store.organisation),
    legal_name: input.legal_name,
    trading_name: input.trading_name,
    organisation_type: input.organisation_type,
    registration_number: registration,
    tax_number: input.tax_number ? input.tax_number.toUpperCase() : null,
    email: org.email,
    phone_number: org.phone,
    website: input.website,
    country_code: input.country_code,
    status: "PENDING",
    status_description: null,
    merchant_code: null,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  };
  store.organisation.push(organisation);
  store.organisation_product.push({
    id: nextId(store.organisation_product),
    organisation_id: organisation.id,
    product_code: "psp",
    product_role: "MERCHANT",
    status: "PENDING",
    status_description: null,
    synced_at: null,
    service_live: false,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  });
  for (const address of input.addresses)
    store.organisation_address.push({
      id: nextId(store.organisation_address),
      organisation_id: organisation.id,
      ...address,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    });
  for (const { person, email, phone } of people) {
    const row = findOrCreatePerson(store, person, email, phone);
    store.organisation_person.push({
      id: nextId(store.organisation_person),
      organisation_id: organisation.id,
      person_id: row.id,
      relationship: person.relationship,
      position_title: person.position_title,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    });
  }
  audit(ctx, organisation.id, "MERCHANT_CREATED", {
    legal_name: organisation.legal_name,
    registration_number: organisation.registration_number,
  });
  return envelope(201, profileOf(store, organisation), `${organisation.legal_name} captured`);
}

function update(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = updateInput.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data as Partial<z.infer<typeof captureInput>> & { updated_at: string };
  if (!isCurrentVersion(input.updated_at, organisation.updated_at))
    return envelope(409, profileOf(store, organisation), undefined, { errorCode: "STALE_VERSION" });
  const errors: FieldProblem[] = [];
  if (input.country_code !== undefined && !isCountry(input.country_code))
    errors.push({ field: "country_code", message: "Choose a country from the list" });
  const checked = contacts(input);
  errors.push(...checked.errors);
  if (errors.length) return invalid(errors);
  const registration = input.registration_number?.toUpperCase();
  const country = input.country_code ?? organisation.country_code;
  if (
    registration &&
    store.organisation.some(
      (row) =>
        row.id !== organisation.id &&
        !row.is_deleted &&
        row.country_code === country &&
        row.registration_number?.toUpperCase() === registration
    )
  )
    return invalid(
      [{ field: "registration_number", message: "Already captured" }],
      "DUPLICATE",
      "Already captured"
    );
  const before = { ...organisation };
  const patch: Partial<Organisation> = {};
  if (input.legal_name !== undefined) patch.legal_name = input.legal_name;
  if (input.trading_name !== undefined) patch.trading_name = input.trading_name;
  if (input.organisation_type !== undefined) patch.organisation_type = input.organisation_type;
  if (registration !== undefined) patch.registration_number = registration;
  if (input.tax_number !== undefined)
    patch.tax_number = input.tax_number ? input.tax_number.toUpperCase() : null;
  if (input.email !== undefined) patch.email = checked.email;
  if (input.phone_number !== undefined) patch.phone_number = checked.phone;
  if (input.website !== undefined) patch.website = input.website;
  if (input.country_code !== undefined) patch.country_code = input.country_code;
  Object.assign(organisation, patch, { updated_at: nowIso() });
  const keys = Object.keys(patch) as (keyof Organisation)[];
  audit(
    ctx,
    organisation.id,
    "MERCHANT_UPDATED",
    Object.fromEntries(keys.map((key) => [key, organisation[key]])),
    Object.fromEntries(keys.map((key) => [key, before[key]]))
  );
  return envelope(200, profileOf(store, organisation), "Merchant details saved");
}

function saveAddress(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = addressInput.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  if (!isCountry(parsed.data.country_code))
    return invalid([{ field: "country_code", message: "Choose a country from the list" }]);
  const now = nowIso();
  const existing = store.organisation_address.find(
    (row) =>
      row.organisation_id === organisation.id && row.address_type === parsed.data.address_type
  );
  // One address per type: saving a type replaces it, restoring a deleted row (spec rule 10).
  if (existing) Object.assign(existing, parsed.data, { is_deleted: false, updated_at: now });
  else
    store.organisation_address.push({
      id: nextId(store.organisation_address),
      organisation_id: organisation.id,
      ...parsed.data,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    });
  audit(ctx, organisation.id, "ADDRESS_SAVED", { address_type: parsed.data.address_type });
  return envelope(200, profileOf(store, organisation), "Address saved");
}

function addPerson(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = personInput.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const checked = contacts(parsed.data);
  if (checked.errors.length) return invalid(checked.errors);
  const person = findOrCreatePerson(store, parsed.data, checked.email, checked.phone);
  const existing = store.organisation_person.find(
    (row) =>
      row.organisation_id === organisation.id &&
      row.person_id === person.id &&
      row.relationship === parsed.data.relationship
  );
  if (existing && !existing.is_deleted)
    return invalid(
      [{ field: "relationship", message: "Already linked in this role" }],
      "DUPLICATE",
      "Already linked"
    );
  const now = nowIso();
  if (existing)
    Object.assign(existing, {
      is_deleted: false,
      position_title: parsed.data.position_title,
      updated_at: now,
    });
  else
    store.organisation_person.push({
      id: nextId(store.organisation_person),
      organisation_id: organisation.id,
      person_id: person.id,
      relationship: parsed.data.relationship,
      position_title: parsed.data.position_title,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    });
  audit(ctx, organisation.id, "PERSON_ADDED", {
    person_id: person.id,
    relationship: parsed.data.relationship,
  });
  return envelope(200, profileOf(store, organisation), `${personName(person)} added`);
}

function removePerson(
  ctx: MockContext,
  organisation: Organisation,
  linkId: number
): ApiEnvelope<unknown> {
  const { store } = ctx;
  const links = store.organisation_person.filter(
    (row) => row.organisation_id === organisation.id && !row.is_deleted
  );
  const link = links.find((row) => row.id === linkId);
  if (!link) return envelope(404);
  if (links.length === 1)
    return invalid([{ field: "people", message: "A merchant keeps at least one person" }]);
  link.is_deleted = true;
  link.updated_at = nowIso();
  audit(ctx, organisation.id, "PERSON_REMOVED", null, {
    person_id: link.person_id,
    relationship: link.relationship,
  });
  return envelope(200, profileOf(store, organisation), "Person removed");
}

const uploadInput = z.strictObject({
  owner_type: z.enum(["ORGANISATION", "PERSON"]),
  person_id: z.number().int().positive().nullish(),
  document_type: z.string(),
  document_number: optional(40),
  file: z.strictObject({
    name: required(200),
    mime_type: z.string(),
    size_bytes: z.number().int().positive(),
    content_base64: z.string().min(1),
  }),
});

function upload(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = uploadInput.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const errors: FieldProblem[] = [];
  const types =
    input.owner_type === "PERSON"
      ? MERCHANT_OPTIONS.document_types.person
      : MERCHANT_OPTIONS.document_types.organisation;
  if (!types.some((type) => type.code === input.document_type))
    errors.push({ field: "document_type", message: "Choose a document type from the list" });
  if (!ALLOWED_FILES.includes(input.file.mime_type))
    errors.push({ field: "file", message: "Upload a PDF, JPEG or PNG" });
  else if (input.file.size_bytes > MAX_FILE_BYTES)
    errors.push({ field: "file", message: "Files are at most 10 MB" });
  const linked =
    input.owner_type === "ORGANISATION" ||
    store.organisation_person.some(
      (row) =>
        row.organisation_id === organisation.id &&
        row.person_id === input.person_id &&
        !row.is_deleted
    );
  if (!linked) errors.push({ field: "person_id", message: "Choose one of this merchant's people" });
  if (errors.length) return invalid(errors);
  const now = nowIso();
  const id = nextId(store.kyc_document);
  const fileUrl = `mock://kyc/${organisation.id}/${id}`;
  store.files.set(fileUrl, {
    mimeType: input.file.mime_type,
    contentBase64: input.file.content_base64,
  });
  const doc: KycDocument = {
    id,
    organisation_id: organisation.id,
    person_id: input.owner_type === "PERSON" ? input.person_id! : null,
    document_type: input.document_type,
    document_number: input.document_number,
    file_url: fileUrl,
    mime_type: input.file.mime_type,
    file_size_bytes: input.file.size_bytes,
    reviewed_at: null,
    status: "UPLOADED",
    status_description: null,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  };
  store.kyc_document.push(doc);
  audit(ctx, organisation.id, "DOCUMENT_UPLOADED", {
    document_id: id,
    document_type: input.document_type,
  });
  return envelope(201, documentView(store, organisation, doc), "Document uploaded");
}

function file(ctx: MockContext, doc: KycDocument): ApiEnvelope<unknown> {
  const stored = ctx.store.files.get(doc.file_url);
  if (!stored) return envelope(404);
  // A real BFF returns a short-lived signed link to object storage.
  return envelope(200, {
    url: `data:${stored.mimeType};base64,${stored.contentBase64}`,
    expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
  });
}

const reviewInput = z.strictObject({
  decision: z.enum(["ACCEPTED", "REJECTED"]),
  reason: z.string().nullish(),
  updated_at: z.string(),
});

function review(
  ctx: MockContext,
  organisation: Organisation,
  doc: KycDocument
): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = reviewInput.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (!isCurrentVersion(input.updated_at, doc.updated_at))
    return envelope(409, documentView(store, organisation, doc), undefined, {
      errorCode: "STALE_VERSION",
    });
  if (doc.status !== "UPLOADED")
    return invalid([{ field: "decision", message: "This document has already been reviewed" }]);
  const why = input.reason ? reason.safeParse(input.reason) : null;
  if (input.decision === "REJECTED" && !why?.success)
    return invalid([{ field: "reason", message: "Give a reason of at least 3 characters" }]);
  const now = nowIso();
  Object.assign(doc, {
    status: input.decision,
    status_description: input.decision === "REJECTED" ? why!.data : null,
    reviewed_at: now,
    updated_at: now,
  });
  audit(ctx, organisation.id, "DOCUMENT_REVIEWED", { document_id: doc.id, status: input.decision });
  return envelope(
    200,
    documentView(store, organisation, doc),
    input.decision === "ACCEPTED" ? "Document accepted" : "Document rejected"
  );
}

const checkInput = z.strictObject({
  subject_type: z.enum(["ORGANISATION", "PERSON", "DOCUMENT"]),
  subject_id: z.number().int().positive(),
  mode: z.enum(["RUN", "MANUAL"]),
  result: z.enum(["PASS", "FAIL", "REVIEW", "ERROR"]).nullish(),
  note: z.string().nullish(),
});
const PROVIDERS = {
  ORGANISATION: "BUSINESS_REGISTRY",
  PERSON: "ID_REGISTRY",
  DOCUMENT: "DOCUMENT_VERIFICATION",
} as const;

function recordCheck(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = checkInput.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const belongs =
    input.subject_type === "ORGANISATION"
      ? input.subject_id === organisation.id
      : input.subject_type === "PERSON"
        ? store.organisation_person.some(
            (row) =>
              row.organisation_id === organisation.id &&
              row.person_id === input.subject_id &&
              !row.is_deleted
          )
        : documentsOf(store, organisation.id).some((row) => row.id === input.subject_id);
  if (!belongs) return envelope(404, null, "That subject isn't part of this merchant");
  let result: string;
  let note: string | null = null;
  if (input.mode === "MANUAL") {
    const why = reason.safeParse(input.note ?? "");
    const errors: FieldProblem[] = [];
    if (!input.result) errors.push({ field: "result", message: "Choose the result" });
    if (!why.success)
      errors.push({ field: "note", message: "Say what was checked (at least 3 characters)" });
    if (errors.length) return invalid(errors);
    result = input.result!;
    note = why.data!;
  } else {
    // The mock's providers: a registry finds a merchant with a registration number; ID checks pass.
    result =
      input.subject_type === "ORGANISATION" && !organisation.registration_number
        ? "REVIEW"
        : "PASS";
  }
  const now = nowIso();
  const check: KycCheck = {
    id: nextId(store.kyc_check),
    kyc_document_id: input.subject_type === "DOCUMENT" ? input.subject_id : null,
    person_id: input.subject_type === "PERSON" ? input.subject_id : null,
    organisation_id: input.subject_type === "ORGANISATION" ? input.subject_id : null,
    provider: input.mode === "MANUAL" ? "MANUAL" : PROVIDERS[input.subject_type],
    result,
    merchant_id: organisation.id,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  };
  store.kyc_check.push(check);
  audit(ctx, organisation.id, "CHECK_RECORDED", {
    check_id: check.id,
    provider: check.provider,
    result,
    ...(note ? { note } : {}),
  });
  return envelope(
    201,
    checkView(store, organisation, check),
    `Check recorded: ${result.toLowerCase()}`
  );
}

const kybInput = z.strictObject({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().nullish(),
  updated_at: z.string(),
});

function decideKyb(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const { store, request, userId } = ctx;
  const parsed = kybInput.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const psp = pspRow(store, organisation.id)!;
  if (psp.status !== "PENDING")
    return invalid([
      { field: "decision", message: "KYB has already been decided for this merchant" },
    ]);
  if (auditActor(store, organisation.id, ["MERCHANT_CREATED"])?.id === userId)
    return refused(
      403,
      "KYB_MAKER_CHECKER",
      "You captured this merchant, so another approver must decide its KYB"
    );
  if (!isCurrentVersion(input.updated_at, organisation.updated_at))
    return envelope(409, profileOf(store, organisation), undefined, { errorCode: "STALE_VERSION" });
  const now = nowIso();
  if (input.decision === "REJECT") {
    const why = reason.safeParse(input.reason ?? "");
    if (!why.success)
      return invalid([{ field: "reason", message: "Give a reason of at least 3 characters" }]);
    Object.assign(psp, { status: "REJECTED", status_description: why.data, updated_at: now });
    organisation.updated_at = now;
    audit(ctx, organisation.id, "KYB_REJECTED", { kyb_status: "REJECTED", reason: why.data });
    return envelope(200, profileOf(store, organisation), "KYB rejected");
  }
  const blockers: FieldProblem[] = [];
  const unreviewed = documentsOf(store, organisation.id).filter(
    (doc) => doc.status === "UPLOADED"
  ).length;
  if (unreviewed)
    blockers.push({
      field: "documents",
      message: `${unreviewed} document${unreviewed === 1 ? "" : "s"} still to review`,
    });
  const failing = latestChecks(store, organisation.id).filter(
    (check) => check.result !== "PASS"
  ).length;
  if (failing)
    blockers.push({
      field: "checks",
      message: `${failing} subject${failing === 1 ? "'s" : "s'"} latest check isn't a pass`,
    });
  if (blockers.length) return invalid(blockers, "KYB_BLOCKED", "KYB can't be approved yet");
  Object.assign(psp, { status: "ACTIVE", status_description: null, updated_at: now });
  Object.assign(organisation, { status: "ACTIVE", status_description: null, updated_at: now });
  audit(ctx, organisation.id, "KYB_APPROVED", { kyb_status: "ACTIVE" });
  return envelope(200, profileOf(store, organisation), "KYB approved");
}

const featureInput = z.strictObject({
  feature: z.enum(["COLLECTION", "PAYOUT"]),
  action: z.enum(["ENABLE", "SUSPEND", "REACTIVATE"]),
  reason: z.string().nullish(),
});

function changeFeature(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = featureInput.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (pspRow(store, organisation.id)?.status !== "ACTIVE" || organisation.status !== "ACTIVE")
    return refused(
      422,
      "FEATURE_NOT_ALLOWED",
      "Features can be switched on only after KYB approval"
    );
  const code = FEATURE_PRODUCTS[input.feature as FeatureName];
  const row = featureRows(store, organisation.id).find((feature) => feature.product_code === code);
  const now = nowIso();
  if (input.action === "ENABLE") {
    if (row)
      return invalid(
        [{ field: "feature", message: "Already switched on" }],
        "DUPLICATE",
        `${input.feature.toLowerCase()} is already switched on`
      );
    store.organisation_product.push({
      id: nextId(store.organisation_product),
      organisation_id: organisation.id,
      product_code: code,
      product_role: "MERCHANT",
      status: "ACTIVE",
      status_description: null,
      // Identity publishes the merchant; the service picks it up a little later (rule 4).
      synced_at: new Date(Date.now() + FEATURE_SYNC_MS).toISOString(),
      service_live: false,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    });
    audit(ctx, organisation.id, "FEATURE_ENABLED", { feature: code });
    return envelope(
      200,
      profileOf(store, organisation),
      `${titleFeature(input.feature)} switched on; waiting for sync`
    );
  }
  const why = reason.safeParse(input.reason ?? "");
  if (!why.success)
    return invalid([{ field: "reason", message: "Give a reason of at least 3 characters" }]);
  const from = input.action === "SUSPEND" ? "ACTIVE" : "SUSPENDED";
  if (!row || row.status !== from)
    return invalid([
      { field: "action", message: input.action === "SUSPEND" ? "Not active" : "Not suspended" },
    ]);
  Object.assign(row, {
    status: input.action === "SUSPEND" ? "SUSPENDED" : "ACTIVE",
    status_description: why.data,
    updated_at: now,
  });
  audit(
    ctx,
    organisation.id,
    input.action === "SUSPEND" ? "FEATURE_SUSPENDED" : "FEATURE_REACTIVATED",
    {
      feature: code,
      reason: why.data,
    }
  );
  return envelope(
    200,
    profileOf(store, organisation),
    `${titleFeature(input.feature)} ${input.action === "SUSPEND" ? "suspended" : "reactivated"}`
  );
}

const titleFeature = (feature: string) => (feature === "COLLECTION" ? "Collection" : "Payout");
