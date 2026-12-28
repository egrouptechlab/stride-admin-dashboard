import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  grants: [] as { permissionCode: string }[],
  resync: vi.fn(),
}));
vi.mock("@/lib/auth/session-server", () => ({
  requireSession: async () => ({ user: { id: 1 }, grants: mocks.grants }),
}));
vi.mock("@/lib/api/session-api", () => ({
  withSessionApi: async () => ({ resync: mocks.resync }),
}));
import { resyncMerchantAction } from "./resync-actions";

const key = "4f9a2a5e-5d0e-4c52-9b1a-6a7e1d2c3b40";

beforeEach(() => {
  vi.stubEnv("IDENTITY_API_BASE_URL", "http://identity.test/api/v1");
  mocks.grants = [{ permissionCode: "backoffice.merchant.sync" }];
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("resyncMerchantAction", () => {
  it("needs identity's backoffice.merchant.sync before calling identity", async () => {
    mocks.grants = [{ permissionCode: "backoffice.merchant.edit" }];
    expect(await resyncMerchantAction({ merchantId: 101, idempotencyKey: key })).toMatchObject({
      success: false,
      resultCode: 403,
    });
    expect(mocks.resync).not.toHaveBeenCalled();
  });

  it("is unavailable without identity-service", async () => {
    vi.stubEnv("IDENTITY_API_BASE_URL", "");
    expect(await resyncMerchantAction({ merchantId: 101, idempotencyKey: key })).toMatchObject({
      resultCode: 403,
    });
  });

  it("returns each service's outcome, with the submission's key", async () => {
    mocks.resync.mockResolvedValue({
      resultCode: 200,
      success: true,
      message: "OK",
      data: {
        organisation_id: 101,
        results: { collection: "DELIVERED", payout: "HTTP_422", finance: "DELIVERED" },
      },
    });
    const result = await resyncMerchantAction({ merchantId: 101, idempotencyKey: key });
    expect(mocks.resync).toHaveBeenCalledWith(101, key);
    expect(result).toMatchObject({
      success: true,
      result: {
        organisationId: 101,
        results: { collection: "DELIVERED", payout: "HTTP_422", finance: "DELIVERED" },
      },
    });
  });

  it("passes identity's refusal through", async () => {
    mocks.resync.mockResolvedValue({
      resultCode: 404,
      success: false,
      message: "Merchant not found.",
      data: null,
    });
    expect(await resyncMerchantAction({ merchantId: 999, idempotencyKey: key })).toMatchObject({
      success: false,
      resultCode: 404,
      message: "Merchant not found.",
    });
  });
});
