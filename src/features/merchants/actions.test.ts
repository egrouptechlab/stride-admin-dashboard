// @vitest-environment node
// Server Actions run in Node, whose File has arrayBuffer() (jsdom's does not).
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const fakes = vi.hoisted(() => ({
  capture: vi.fn(),
  upload: vi.fn(),
  decideKyb: vi.fn(),
}));
vi.mock("./api", () => ({ createMerchantsApi: () => fakes }));
import { signInAs } from "@/test/session";
import { captureMerchantAction, decideKybAction, uploadDocumentAction } from "./actions";

const key = () => crypto.randomUUID();
const ok = { resultCode: 200, success: true, message: "OK", data: { id: 42 } };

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
    merchantId: "6",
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
  for (const fake of Object.values(fakes)) fake.mockReset();
  fakes.capture.mockResolvedValue(ok);
  fakes.upload.mockResolvedValue(ok);
  fakes.decideKyb.mockResolvedValue(ok);
  signInAs("brian.otieno");
});

describe("capturing a merchant", () => {
  it("is refused without backoffice.merchant.edit, before the BFF is asked", async () => {
    signInAs("samuel.kariuki");
    expect(await captureMerchantAction({ ...capture, idempotencyKey: key() })).toMatchObject({
      resultCode: 403,
    });
    expect(fakes.capture).not.toHaveBeenCalled();
  });

  it("needs an idempotency key", async () => {
    expect((await captureMerchantAction(capture)).resultCode).toBe(422);
    expect(fakes.capture).not.toHaveBeenCalled();
  });

  it("points at the existing merchant when the registration is already captured", async () => {
    fakes.capture.mockResolvedValue({
      resultCode: 422,
      success: false,
      message: "Invalid",
      data: { id: 1 },
      errorCode: "DUPLICATE",
      errors: [{ field: "registration_number", message: "Already captured" }],
    });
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
    expect(fakes.upload).not.toHaveBeenCalled();
  });

  it("sends the file's exact bytes to the BFF", async () => {
    expect((await uploadDocumentAction(documentForm())).success).toBe(true);
    const [merchantId, body] = fakes.upload.mock.calls[0];
    expect(merchantId).toBe(6);
    expect(body).toMatchObject({ document_type: "CR12" });
    expect(Buffer.from(body.file.content_base64, "base64").toString()).toBe("%PDF-1.4 sample");
  });
});

describe("KYB and features", () => {
  it("shows the BFF's maker-checker refusal with its code", async () => {
    signInAs("achieng.odera");
    fakes.decideKyb.mockResolvedValue({
      resultCode: 409,
      success: false,
      message: "You captured this merchant",
      data: null,
      errorCode: "KYB_MAKER_CHECKER",
    });
    const result = await decideKybAction({
      merchantId: 8,
      decision: "APPROVE",
      updatedAt: "2026-01-01T00:00:00Z",
      idempotencyKey: key(),
    });
    expect(result.message).toMatch(/\(KYB_MAKER_CHECKER\)$/);
  });

  it("refuses a KYB decision without backoffice.kyb.approve", async () => {
    signInAs("faith.njeri"); // the COO reads merchants
    expect(
      await decideKybAction({
        merchantId: 8,
        decision: "APPROVE",
        updatedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
    expect(fakes.decideKyb).not.toHaveBeenCalled();
  });

  it("needs a reason to reject KYB, before asking the BFF", async () => {
    signInAs("kevin.mutua");
    expect(
      await decideKybAction({
        merchantId: 8,
        decision: "REJECT",
        reason: " ",
        updatedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: key(),
      })
    ).toMatchObject({
      resultCode: 422,
      fieldErrors: { reason: expect.any(String) },
    });
    expect(fakes.decideKyb).not.toHaveBeenCalled();
  });
});
