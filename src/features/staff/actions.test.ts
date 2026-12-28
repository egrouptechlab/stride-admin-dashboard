import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const fakes = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  setStatus: vi.fn(),
  resetCredentials: vi.fn(),
  detail: vi.fn(),
}));
vi.mock("./api", () => ({ createStaffApi: () => fakes }));
import { signInAs } from "@/test/session";
import {
  createStaffAction,
  resetStaffCredentialsAction,
  setStaffStatusAction,
  updateStaffAction,
} from "./actions";

const form = {
  firstName: "Amina",
  middleName: "",
  lastName: "Hassan",
  username: "amina.hassan",
  email: "amina.hassan@onwards.example",
  phone: "0712 999 001",
  idempotencyKey: "4f9a2a5e-5d0e-4c52-9b1a-6a7e1d2c3b40",
};
const ok = { resultCode: 200, success: true, message: "OK", data: { id: 42 } };

beforeEach(() => {
  for (const fake of Object.values(fakes)) fake.mockReset();
  fakes.create.mockResolvedValue(ok);
  fakes.update.mockResolvedValue(ok);
  fakes.setStatus.mockResolvedValue(ok);
  fakes.resetCredentials.mockResolvedValue(ok);
  signInAs("ian.mugo");
});

describe("staff actions", () => {
  it("refuse a user without backoffice.staff.manage before asking the BFF", async () => {
    signInAs("samuel.kariuki");
    expect(await createStaffAction(form)).toMatchObject({ success: false, resultCode: 403 });
    expect(fakes.create).not.toHaveBeenCalled();
  });

  it("need an idempotency key before asking the BFF", async () => {
    const withoutKey = { ...form, idempotencyKey: undefined };
    expect((await createStaffAction(withoutKey)).resultCode).toBe(422);
    expect(fakes.create).not.toHaveBeenCalled();
  });

  it("put the BFF's duplicate errors on the form's fields", async () => {
    fakes.create.mockResolvedValue({
      resultCode: 422,
      success: false,
      message: "Invalid",
      data: null,
      errorCode: "DUPLICATE",
      errors: [{ field: "username" }, { field: "phone_number" }],
    });
    const result = await createStaffAction(form);
    expect(result).toMatchObject({
      resultCode: 422,
      fieldErrors: { username: "Already in use", phone: "Already in use" },
    });
  });

  it("require a reason to suspend, without asking the BFF", async () => {
    const result = await setStaffStatusAction({
      id: 1,
      status: "SUSPENDED",
      reason: " ",
      updatedAt: "2026-01-01T00:00:00Z",
      idempotencyKey: crypto.randomUUID(),
    });
    expect(result).toMatchObject({ resultCode: 422, fieldErrors: { reason: expect.any(String) } });
    expect(fakes.setStatus).not.toHaveBeenCalled();
  });

  it("say when someone else changed the record first", async () => {
    fakes.update.mockResolvedValue({
      resultCode: 409,
      success: false,
      message: "Stale",
      data: null,
      errorCode: "STALE_VERSION",
    });
    const result = await updateStaffAction({
      id: 1,
      firstName: "Brian",
      middleName: "",
      lastName: "Again",
      email: "",
      phone: "",
      updatedAt: "2026-01-01T00:00:00Z",
      idempotencyKey: crypto.randomUUID(),
    });
    expect(result).toMatchObject({
      resultCode: 409,
      message: "Changed by someone else. Review the latest details and try again.",
    });
  });

  it("show a refusal with the BFF's code", async () => {
    fakes.setStatus.mockResolvedValue({
      resultCode: 409,
      success: false,
      message: "Can't change your own account",
      data: null,
      errorCode: "SELF_ACCESS",
    });
    const result = await setStaffStatusAction({
      id: 1,
      status: "SUSPENDED",
      reason: "Testing",
      updatedAt: "2026-01-01T00:00:00Z",
      idempotencyKey: crypto.randomUUID(),
    });
    expect(result.message).toMatch(/\(SELF_ACCESS\)$/);
  });

  it("reset another person's credentials once, with a reason", async () => {
    const input = {
      id: 1,
      reason: "Lost access to their mailbox",
      updatedAt: "2026-01-01T00:00:00Z",
      idempotencyKey: crypto.randomUUID(),
    };
    expect((await resetStaffCredentialsAction({ ...input, reason: " " })).resultCode).toBe(422);
    expect((await resetStaffCredentialsAction(input)).success).toBe(true);
    expect(fakes.resetCredentials).toHaveBeenCalledWith(
      1,
      { reason: input.reason, updated_at: input.updatedAt },
      input.idempotencyKey
    );
  });

  it("refuse a credentials reset without backoffice.staff.manage", async () => {
    signInAs("samuel.kariuki");
    expect(
      await resetStaffCredentialsAction({
        id: 1,
        reason: "Lost access",
        updatedAt: "2026-01-01T00:00:00Z",
        idempotencyKey: crypto.randomUUID(),
      })
    ).toMatchObject({ success: false, resultCode: 403 });
  });
});
