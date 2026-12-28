import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  grants: [] as { permissionCode: string }[],
  deliver: vi.fn(),
}));
vi.mock("@/lib/auth/session-server", () => ({
  requireSession: async () => ({ user: { id: 1 }, grants: mocks.grants }),
}));
vi.mock("@/lib/api/session-api", () => ({
  withSessionApi: async () => ({ deliver: mocks.deliver }),
}));
import { deliverReferenceAction } from "./actions";

const key = "4f9a2a5e-5d0e-4c52-9b1a-6a7e1d2c3b40";

beforeEach(() => {
  vi.stubEnv("IDENTITY_API_BASE_URL", "http://identity.test/api/v1");
  mocks.grants = [{ permissionCode: "REFERENCE_SYNC" }];
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("deliverReferenceAction", () => {
  it("needs identity's REFERENCE_SYNC before calling identity", async () => {
    mocks.grants = [{ permissionCode: "backoffice.staff.manage" }];
    expect(
      await deliverReferenceAction({ kind: "countries", code: "KE", idempotencyKey: key })
    ).toMatchObject({ success: false, resultCode: 403 });
    expect(mocks.deliver).not.toHaveBeenCalled();
  });

  it("is unavailable without identity-service", async () => {
    vi.stubEnv("IDENTITY_API_BASE_URL", "");
    expect(
      await deliverReferenceAction({ kind: "countries", code: "KE", idempotencyKey: key })
    ).toMatchObject({ resultCode: 403 });
  });

  it("refuses a malformed code on its field", async () => {
    const result = await deliverReferenceAction({
      kind: "currencies",
      code: "KENYA",
      idempotencyKey: key,
    });
    expect(result).toMatchObject({ resultCode: 422, fieldErrors: { code: expect.any(String) } });
    expect(mocks.deliver).not.toHaveBeenCalled();
  });

  it("returns each service's outcome, with the submission's key", async () => {
    const data = {
      kind: "CURRENCY",
      code: "KES",
      currency: { collection: "DELIVERED", payout: "DELIVERED", finance: "NOT_CONFIGURED" },
      country: {},
    };
    mocks.deliver.mockResolvedValue({ resultCode: 200, success: true, message: "OK", data });
    const result = await deliverReferenceAction({
      kind: "currencies",
      code: "kes",
      idempotencyKey: key,
    });
    expect(mocks.deliver).toHaveBeenCalledWith("currencies", "KES", key);
    expect(result).toMatchObject({ success: true, result: data });
  });

  it("passes identity's refusal through", async () => {
    mocks.deliver.mockResolvedValue({
      resultCode: 404,
      success: false,
      message: "Country not found.",
      data: null,
    });
    expect(
      await deliverReferenceAction({ kind: "countries", code: "ZZ", idempotencyKey: key })
    ).toMatchObject({ success: false, resultCode: 404, message: "Country not found." });
  });
});
