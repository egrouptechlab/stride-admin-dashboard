import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const sessionApi = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/api/session-api", async (original) => {
  const actual = await original<typeof import("@/lib/api/session-api")>();
  return {
    ...actual,
    withSessionApi: (async (...args: Parameters<typeof actual.withSessionApi>) => {
      sessionApi.calls += 1;
      return actual.withSessionApi(...args);
    }) as typeof actual.withSessionApi,
  };
});
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import {
  addBeneficiaryAction,
  loadBeneficiariesPageAction,
  nameEnquiryAction,
  setBeneficiaryStatusAction,
} from "./beneficiary-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const named = (name: string) =>
  getMockStore().beneficiary.find((row) => row.display_name === name)!;
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("beneficiary actions (PAY-06)", () => {
  it("load the list for payout viewers, refusing unknown filters before any API call", async () => {
    signInAs("john.doe");
    expect((await loadBeneficiariesPageAction({})).success).toBe(false);
    signInAs("samuel.kariuki");
    expect((await loadBeneficiariesPageAction({ destinationType: "CASH" as "TILL" })).success).toBe(
      false
    );
    expect(sessionApi.calls).toBe(0);
    const page = await loadBeneficiariesPageAction({});
    expect(page.success).toBe(true);
    expect(page.data!.items.every((row) => !("destination" in row))).toBe(true);
  });

  it("refuse writes without psp.beneficiary.manage, before any API call", async () => {
    signInAs("samuel.kariuki");
    const peter = named("Peter Njoroge");
    expect(
      (
        await nameEnquiryAction({
          publicId: peter.public_id,
          updatedAt: peter.updated_at,
          idempotencyKey: key(),
        })
      ).resultCode
    ).toBe(403);
    expect(
      (
        await setBeneficiaryStatusAction({
          publicId: peter.public_id,
          status: "DISABLED",
          reason: "x",
          updatedAt: peter.updated_at,
          idempotencyKey: key(),
        })
      ).resultCode
    ).toBe(403);
    expect(
      (
        await addBeneficiaryAction({
          merchantId: 1,
          countryCode: "KE",
          destinationType: "TILL",
          displayName: "Cafe",
          phoneNumber: "",
          mobileProvider: "",
          bankCode: "",
          accountNumber: "",
          businessShortcode: "5512345",
          businessAccountRef: "",
          idempotencyKey: key(),
        })
      ).resultCode
    ).toBe(403);
    expect(sessionApi.calls).toBe(0);
  });

  it("check the fields by type here before sending, and pass the BFF's duplicate through", async () => {
    signInAs("mercy.wambui");
    const base = {
      merchantId: 2,
      countryCode: "KE",
      displayName: "Otieno Wekesa",
      phoneNumber: "",
      mobileProvider: "",
      bankCode: "",
      accountNumber: "",
      businessShortcode: "",
      businessAccountRef: "",
      idempotencyKey: key(),
    };
    const bad = await addBeneficiaryAction({
      ...base,
      destinationType: "MOBILE_MONEY",
      phoneNumber: "123",
    });
    expect(bad.fieldErrors).toMatchObject({
      phoneNumber: expect.any(String),
      mobileProvider: expect.any(String),
    });
    expect(sessionApi.calls).toBe(0);
    const duplicate = await addBeneficiaryAction({
      ...base,
      destinationType: "MOBILE_MONEY",
      phoneNumber: "0722334455",
      mobileProvider: "SAFKE",
    });
    expect(duplicate).toMatchObject({ success: false, resultCode: 422 });
    expect(duplicate.message).toContain("already");
    expect(duplicate.message).toContain("(DUPLICATE)");
    expect(duplicate.data).toMatchObject({ existing: { publicId: expect.any(String) } });
  });

  it("add, verify and disable with a reason, each with the version seen", async () => {
    signInAs("mercy.wambui");
    const added = await addBeneficiaryAction({
      merchantId: 1,
      countryCode: "KE",
      destinationType: "PESALINK_PHONE",
      displayName: "Grace Mutheu",
      phoneNumber: "0701 556 677",
      mobileProvider: "",
      bankCode: "",
      accountNumber: "",
      businessShortcode: "",
      businessAccountRef: "",
      idempotencyKey: key(),
    });
    expect(added.success).toBe(true);
    expect(added.data).toMatchObject({
      publicId: expect.any(String),
      destinationMasked: "••••••6677",
    });
    expect(added.data).not.toHaveProperty("destination");
    expect(JSON.stringify(added.data)).not.toContain("0701 556 677");
    const row = named("Grace Mutheu");
    expect(
      (
        await nameEnquiryAction({
          publicId: row.public_id,
          updatedAt: row.updated_at,
          idempotencyKey: key(),
        })
      ).success
    ).toBe(true);
    expect(named("Grace Mutheu").verification_status).toBe("VERIFIED");
    const noReason = await setBeneficiaryStatusAction({
      publicId: row.public_id,
      status: "DISABLED",
      reason: " ",
      updatedAt: named("Grace Mutheu").updated_at,
      idempotencyKey: key(),
    });
    expect(noReason.fieldErrors).toMatchObject({ reason: expect.any(String) });
    expect(sessionApi.calls).toBe(2);
    const off = await setBeneficiaryStatusAction({
      publicId: row.public_id,
      status: "DISABLED",
      reason: "Left the company",
      updatedAt: named("Grace Mutheu").updated_at,
      idempotencyKey: key(),
    });
    expect(off.success).toBe(true);
    expect(named("Grace Mutheu").status).toBe("DISABLED");
  });
});
