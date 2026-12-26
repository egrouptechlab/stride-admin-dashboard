// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import {
  createApiClientAction,
  createMerchantUserAction,
  merchantUserAction,
} from "./setup-actions";

// Server Actions for ONB-09, ONB-10: the permission is checked before any API call, input
// rules refuse on the field, the BFF's refusals come through with their code. Collection and
// payout setup (ONB-07, ONB-08) are tested in collections/config/actions.test.ts now.
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({ value: issueMockToken(idOf(username)) });
const key = () => crypto.randomUUID();
const ACME = 1;
const TAUSI = 6;

beforeEach(() => {
  resetMockStore();
  signInAs("brian.otieno");
});

describe("user and API key actions (ONB-09, ONB-10)", () => {
  it("offers merchant users merchant roles only", async () => {
    const result = await createMerchantUserAction({
      merchantId: ACME,
      firstName: "Amani",
      middleName: "",
      lastName: "Juma",
      email: "amani.juma@mail.example",
      phoneNumber: "",
      jobTitle: "",
      roles: ["PSP_ADMIN"],
      idempotencyKey: key(),
    });
    expect(result.resultCode).toBe(422);
    expect(result.fieldErrors?.roles).toBeTruthy();
    const none = await createMerchantUserAction({
      merchantId: ACME,
      firstName: "Amani",
      lastName: "Juma",
      email: "amani.juma@mail.example",
      roles: [],
      idempotencyKey: key(),
    });
    expect(none.fieldErrors?.roles).toBeTruthy();
  });

  it("creates a key without an identity IP allowlist", async () => {
    const result = await createApiClientAction({
      merchantId: ACME,
      name: "Shop",
      environment: "SANDBOX",
      tokenTtlSeconds: "3600",
      roles: ["MERCHANT_MAKER"],
      idempotencyKey: key(),
    });
    expect(result.success).toBe(true);
    expect(getMockStore().api_client.at(-1)?.allowed_ips).toEqual([]);
  });

  it("returns a new key's secret once; retrying the same submission doesn't show it again", async () => {
    const input = {
      merchantId: ACME,
      name: "Shop",
      environment: "SANDBOX",
      tokenTtlSeconds: "3600",
      roles: ["MERCHANT_VIEWER"],
      idempotencyKey: key(),
    };
    const first = await createApiClientAction(input);
    expect(first.success).toBe(true);
    expect(first.secret?.clientSecret.length).toBeGreaterThanOrEqual(32);
    const retry = await createApiClientAction(input);
    expect(retry.success).toBe(true);
    expect(retry.secret).toBeNull();
  });

  it("passes the BFF's refusal of a live key through with its code", async () => {
    const result = await createApiClientAction({
      merchantId: TAUSI,
      name: "Pharmacy POS",
      environment: "LIVE",
      tokenTtlSeconds: "3600",
      roles: ["MERCHANT_MAKER"],
      idempotencyKey: key(),
    });
    expect(result.resultCode).toBe(422);
    expect(result.message).toContain("(LIVE_NOT_ALLOWED)");
  });

  it("won't send a write without its idempotency key", async () => {
    const result = await createMerchantUserAction({
      merchantId: ACME,
      firstName: "Amani",
      lastName: "Juma",
      email: "amani.juma@mail.example",
      roles: ["MERCHANT_MAKER"],
    });
    expect(result.resultCode).toBe(422);
  });

  it("resends credentials to an active merchant user and makes a new password due", async () => {
    const link = getMockStore().organisation_user.find(
      (row) => row.organisation_id === ACME && row.status === "ACTIVE"
    )!;
    const result = await merchantUserAction({
      merchantId: ACME,
      userId: link.id,
      action: "RESEND_CREDENTIALS",
      idempotencyKey: key(),
    });
    expect(result.success).toBe(true);
    const account = getMockStore().user_account.find((row) => row.id === link.user_account_id)!;
    expect(account.password_change_required).toBe(true);
  });
});
