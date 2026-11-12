import { z } from "zod";
import { type MockContext } from "../context";
import { invalid, refused, writeAudit } from "../core";
import { type ApiEnvelope } from "@/types/api";

// Helpers shared by the onboarding route families (merchants.ts, merchant-setup.ts,
// merchant-access.ts).

export const reason = z
  .string()
  .trim()
  .min(3, "At least 3 characters")
  .max(255, "At most 255 characters");

export /** A Zod failure as field problems, or `UNKNOWN_FIELD`. */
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

export const nextId = (rows: readonly { id: number }[]) =>
  Math.max(0, ...rows.map((row) => row.id)) + 1;

/** Records one audit row against the merchant (spec X-05). */
export const audit = (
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
