import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const fakes = vi.hoisted(() => ({ setStatus: vi.fn() }));
vi.mock("./api", () => ({ createCollectionsApi: () => fakes }));
import { signInAs } from "@/test/session";
import { setPaybillStatusAction, setProviderStatusAction } from "./provider-actions";

const key = () => crypto.randomUUID();
const ok = { resultCode: 200, success: true, message: "OK", data: { id: 1 } };

beforeEach(() => {
  fakes.setStatus.mockReset();
  fakes.setStatus.mockResolvedValue(ok);
});

describe("provider and paybill actions (COL-06)", () => {
  it("refuse without backoffice.provider.manage, and without a reason, before any API call", async () => {
    signInAs("samuel.kariuki"); // the CEO reads, changes nothing
    expect(
      await setPaybillStatusAction({
        id: 1,
        status: "DISABLED",
        reason: "Outage",
        updatedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
    signInAs("daniel.kiprop");
    expect(
      await setPaybillStatusAction({
        id: 1,
        status: "DISABLED",
        reason: "x",
        updatedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 422, fieldErrors: { reason: "Use at least 3 characters" } });
    expect(fakes.setStatus).not.toHaveBeenCalled();
  });

  it("disable a paybill and a provider, passing NO_CHANGE through with its code", async () => {
    signInAs("daniel.kiprop");
    expect(
      await setPaybillStatusAction({
        id: 1,
        status: "DISABLED",
        reason: "Maintenance",
        updatedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: true });
    expect(fakes.setStatus).toHaveBeenCalledWith(
      "paybill",
      1,
      { status: "DISABLED", reason: "Maintenance", updated_at: "2026-01-01T00:00:00Z" },
      expect.any(String)
    );
    fakes.setStatus.mockResolvedValueOnce({
      resultCode: 409,
      success: false,
      message: "Already active",
      data: null,
      errorCode: "NO_CHANGE",
    });
    expect(
      await setProviderStatusAction({
        id: 2,
        status: "ACTIVE",
        reason: "Already on",
        updatedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: false, message: expect.stringContaining("(NO_CHANGE)") });
    expect(fakes.setStatus).toHaveBeenCalledWith(
      "provider",
      2,
      expect.anything(),
      expect.any(String)
    );
  });
});
