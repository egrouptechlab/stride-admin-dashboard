// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const fakes = vi.hoisted(() => ({
  createMerchantUser: vi.fn(),
  createApiClient: vi.fn(),
  resendCredentials: vi.fn(),
  portalAccess: vi.fn(),
}));
vi.mock("./setup-api", async (original) => ({
  ...(await original<typeof import("./setup-api")>()),
  createMerchantSetupApi: () => fakes,
}));
import { signInAs } from "@/test/session";
import {
  createApiClientAction,
  createMerchantUserAction,
  merchantUserAction,
} from "./setup-actions";

// Server Actions for ONB-09, ONB-10: the permission is checked before any API call, input
// rules refuse on the field, the BFF's refusals come through with their code. Collection and
// payout setup (ONB-07, ONB-08) are tested in collections/config/actions.test.ts now.
const key = () => crypto.randomUUID();
const ACME = 1;
const ok = { resultCode: 200, success: true, message: "OK", data: { id: 42 } };

function clientRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 1,
    name: "Shop",
    environment: "SANDBOX",
    client_key: "key_sandbox_123",
    access_token_ttl_seconds: 3600,
    roles: ["MERCHANT_VIEWER"],
    status: "ACTIVE",
    status_description: null,
    previous_secret_expires_at: null,
    last_used_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

beforeEach(() => {
  for (const fake of Object.values(fakes)) fake.mockReset();
  fakes.createMerchantUser.mockResolvedValue(ok);
  fakes.resendCredentials.mockResolvedValue(ok);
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
      roles: ["BACKOFFICE_ADMIN"],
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
    expect(fakes.createMerchantUser).not.toHaveBeenCalled();
  });

  it("creates a key without an identity IP allowlist", async () => {
    fakes.createApiClient.mockResolvedValue({
      ...ok,
      data: clientRow({ roles: ["MERCHANT_MAKER"] }),
    });
    const result = await createApiClientAction({
      merchantId: ACME,
      name: "Shop",
      environment: "SANDBOX",
      tokenTtlSeconds: "3600",
      roles: ["MERCHANT_MAKER"],
      idempotencyKey: key(),
    });
    expect(result.success).toBe(true);
    expect(fakes.createApiClient).toHaveBeenCalled();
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
    fakes.createApiClient.mockResolvedValueOnce({
      ...ok,
      data: { client: clientRow(), client_secret: "s".repeat(40) },
    });
    const first = await createApiClientAction(input);
    expect(first.success).toBe(true);
    expect(first.secret?.clientSecret.length).toBeGreaterThanOrEqual(32);
    // A replay: the BFF answers the same success, but never repeats the secret.
    fakes.createApiClient.mockResolvedValueOnce({
      ...ok,
      data: { client: clientRow(), client_secret: null },
    });
    const retry = await createApiClientAction(input);
    expect(retry.success).toBe(true);
    expect(retry.secret).toBeNull();
  });

  it("passes the BFF's refusal of a live key through with its code", async () => {
    fakes.createApiClient.mockResolvedValue({
      resultCode: 422,
      success: false,
      message: "Live keys need a live merchant",
      data: null,
      errorCode: "LIVE_NOT_ALLOWED",
    });
    const result = await createApiClientAction({
      merchantId: 6,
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
    expect(fakes.createMerchantUser).not.toHaveBeenCalled();
  });

  it("resends credentials to a merchant user", async () => {
    const result = await merchantUserAction({
      merchantId: ACME,
      userId: 7,
      action: "RESEND_CREDENTIALS",
      idempotencyKey: key(),
    });
    expect(result.success).toBe(true);
    expect(fakes.resendCredentials).toHaveBeenCalledWith(ACME, 7, expect.any(String));
  });

  it("grants portal access with a reason", async () => {
    fakes.portalAccess.mockResolvedValue(ok);
    const result = await merchantUserAction({
      merchantId: ACME,
      userId: 7,
      action: "GRANT_PORTAL_ACCESS",
      reason: "go-live",
      idempotencyKey: key(),
    });
    expect(result.success).toBe(true);
    expect(fakes.portalAccess).toHaveBeenCalledWith(
      ACME,
      7,
      { channel: "MERCHANT_PORTAL", status: "ACTIVE", reason: "go-live" },
      expect.any(String)
    );
  });

  it("blocks portal access with a reason", async () => {
    fakes.portalAccess.mockResolvedValue(ok);
    const result = await merchantUserAction({
      merchantId: ACME,
      userId: 7,
      action: "BLOCK_PORTAL_ACCESS",
      reason: "compromised device",
      idempotencyKey: key(),
    });
    expect(result.success).toBe(true);
    expect(fakes.portalAccess).toHaveBeenCalledWith(
      ACME,
      7,
      { channel: "MERCHANT_PORTAL", status: "BLOCKED", reason: "compromised device" },
      expect.any(String)
    );
  });

  it("refuses to grant or block portal access without a reason", async () => {
    const result = await merchantUserAction({
      merchantId: ACME,
      userId: 7,
      action: "GRANT_PORTAL_ACCESS",
      idempotencyKey: key(),
    });
    expect(result.resultCode).toBe(422);
    expect(result.fieldErrors?.reason).toBeTruthy();
    expect(fakes.portalAccess).not.toHaveBeenCalled();
  });
});
