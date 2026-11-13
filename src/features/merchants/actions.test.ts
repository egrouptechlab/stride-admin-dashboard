// @vitest-environment node
// Server Actions run in Node, whose File has arrayBuffer() (jsdom's does not).
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { searchAction } from "@/features/search/actions";
import {
  captureMerchantAction,
  changeFeatureAction,
  decideKybAction,
  uploadDocumentAction,
} from "./actions";

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({ value: issueMockToken(idOf(username)) });
const key = () => crypto.randomUUID();
const TAUSI = 6;
const ZAWADI = 8;
const JUA_KALI = 3;

const capture = {
  legal_name: "Nyota Bakery Limited",
  trading_name: "Nyota Bakery",
  organisation_type: "PRIVATE_COMPANY",
  registration_number: "PVT-2026-030001",
  tax_number: "",
  email: "",
  phone_number: "",
  website: "",
  country_code: "KE",
  addresses: [
    {
      address_type: "REGISTERED",
      address_line1: "1 Kimathi Street",
      address_line2: "",
      city: "Nairobi",
      region: "",
      postal_code: "",
      country_code: "KE",
    },
  ],
  people: [
    {
      relationship: "DIRECTOR",
      position_title: "",
      first_name: "Imani",
      middle_name: "",
      last_name: "Wekesa",
      id_type: "NATIONAL_ID",
      id_number: "AB1234567",
      phone_number: "",
      email: "",
    },
  ],
};

function documentForm(overrides: Record<string, string | Blob> = {}) {
  const form = new FormData();
  const fields: Record<string, string | Blob> = {
    merchantId: String(TAUSI),
    ownerType: "ORGANISATION",
    documentType: "CR12",
    documentNumber: "",
    idempotencyKey: key(),
    file: new File(["%PDF-1.4 sample"], "cr12.pdf", { type: "application/pdf" }),
    ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}

beforeEach(() => {
  resetMockStore();
  signInAs("brian.otieno");
});

describe("capturing a merchant", () => {
  it("is refused without psp.merchant.edit, before the BFF is asked", async () => {
    signInAs("samuel.kariuki");
    const before = getMockStore().organisation.length;
    expect(await captureMerchantAction({ ...capture, idempotencyKey: key() })).toMatchObject({
      resultCode: 403,
    });
    expect(getMockStore().organisation.length).toBe(before);
  });

  it("needs an idempotency key", async () => {
    expect((await captureMerchantAction(capture)).resultCode).toBe(422);
  });

  it("points at the existing merchant when the registration is already captured", async () => {
    const result = await captureMerchantAction({
      ...capture,
      registration_number: "PVT-2019-001234",
      idempotencyKey: key(),
    });
    expect(result).toMatchObject({
      resultCode: 422,
      data: { id: 1 },
      fieldErrors: { registration_number: "Already captured" },
    });
  });
});

describe("uploading a document", () => {
  it("refuses a file that isn't a PDF, JPEG or PNG, or is over 10 MB, without sending it", async () => {
    const before = getMockStore().kyc_document.length;
    const html = await uploadDocumentAction(
      documentForm({ file: new File(["<p>"], "x.html", { type: "text/html" }) })
    );
    expect(html).toMatchObject({ resultCode: 422, fieldErrors: { file: expect.any(String) } });
    const big = await uploadDocumentAction(
      documentForm({
        file: new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf", {
          type: "application/pdf",
        }),
      })
    );
    expect(big).toMatchObject({ resultCode: 422, fieldErrors: { file: expect.any(String) } });
    expect(getMockStore().kyc_document.length).toBe(before);
  });

  it("sends the file's exact bytes to the BFF", async () => {
    expect((await uploadDocumentAction(documentForm())).success).toBe(true);
    const doc = getMockStore().kyc_document.at(-1)!;
    const stored = getMockStore().files.get(doc.file_url)!;
    expect(Buffer.from(stored.contentBase64, "base64").toString()).toBe("%PDF-1.4 sample");
    expect(doc).toMatchObject({
      organisation_id: TAUSI,
      document_type: "CR12",
      status: "UPLOADED",
    });
  });
});

describe("KYB and features", () => {
  it("shows the BFF's maker-checker refusal with its code", async () => {
    signInAs("achieng.odera");
    const updatedAt = getMockStore().organisation.find((row) => row.id === ZAWADI)!.updated_at;
    const result = await decideKybAction({
      merchantId: ZAWADI,
      decision: "APPROVE",
      updatedAt,
      idempotencyKey: key(),
    });
    expect(result.message).toMatch(/\(KYB_MAKER_CHECKER\)$/);
  });

  it("refuses a KYB decision without psp.kyb.approve", async () => {
    signInAs("faith.njeri"); // the COO reads merchants
    const updatedAt = getMockStore().organisation.find((row) => row.id === ZAWADI)!.updated_at;
    expect(
      await decideKybAction({
        merchantId: ZAWADI,
        decision: "APPROVE",
        updatedAt,
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
  });

  it("needs a reason to reject KYB or to suspend a feature, before asking the BFF", async () => {
    signInAs("kevin.mutua");
    const audits = getMockStore().audit_log.length;
    const updatedAt = getMockStore().organisation.find((row) => row.id === ZAWADI)!.updated_at;
    expect(
      await decideKybAction({
        merchantId: ZAWADI,
        decision: "REJECT",
        reason: " ",
        updatedAt,
        idempotencyKey: key(),
      })
    ).toMatchObject({
      resultCode: 422,
      fieldErrors: { reason: expect.any(String) },
    });
    expect(
      await changeFeatureAction({
        merchantId: JUA_KALI,
        feature: "COLLECTION",
        action: "SUSPEND",
        reason: "",
        idempotencyKey: key(),
      })
    ).toMatchObject({
      resultCode: 422,
      fieldErrors: { reason: expect.any(String) },
    });
    expect(getMockStore().audit_log.length).toBe(audits);
  });
});

describe("search links to merchants", () => {
  it("links a merchant result to its profile only for users who can open it", async () => {
    const linked = await searchAction("BARAKA");
    expect(linked.data?.results.find((result) => result.kind === "MERCHANT")?.href).toBe(
      "/onboarding/merchants/2"
    );
    signInAs("john.doe"); // an Admin: no area
    const unlinked = await searchAction("BARAKA");
    expect(
      unlinked.data?.results.find((result) => result.kind === "MERCHANT")?.href
    ).toBeUndefined();
  });
});
