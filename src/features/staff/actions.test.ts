import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import {
  createStaffAction,
  loadStaffAction,
  setStaffStatusAction,
  updateStaffAction,
} from "./actions";

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({ value: issueMockToken(idOf(username)) });
const form = {
  firstName: "Amina",
  middleName: "",
  lastName: "Hassan",
  username: "amina.hassan",
  email: "amina.hassan@onwards.example",
  phone: "0712 999 001",
  idempotencyKey: "4f9a2a5e-5d0e-4c52-9b1a-6a7e1d2c3b40",
};
const staffCount = () =>
  getMockStore().user_account.filter((row) => row.user_type === "STAFF").length;

beforeEach(() => {
  resetMockStore();
  signInAs("ian.mugo");
});

describe("staff actions", () => {
  it("refuse a user without psp.staff.manage before asking the BFF", async () => {
    signInAs("samuel.kariuki");
    const before = staffCount();
    expect(await createStaffAction(form)).toMatchObject({ success: false, resultCode: 403 });
    expect(staffCount()).toBe(before);
  });

  it("need an idempotency key, and apply a retried submission once", async () => {
    const withoutKey = { ...form, idempotencyKey: undefined };
    expect((await createStaffAction(withoutKey)).resultCode).toBe(422);
    const before = staffCount();
    expect((await createStaffAction(form)).success).toBe(true);
    expect((await createStaffAction(form)).success).toBe(true);
    expect(staffCount()).toBe(before + 1);
  });

  it("put the BFF's duplicate errors on the form's fields", async () => {
    const result = await createStaffAction({
      ...form,
      username: "brian.otieno",
      phone: "0712000108",
    });
    expect(result).toMatchObject({
      resultCode: 422,
      fieldErrors: { username: "Already in use", phone: "Already in use" },
    });
  });

  it("require a reason to suspend, without asking the BFF", async () => {
    const id = idOf("faith.njeri");
    const staff = (await loadStaffAction(id)).data!;
    const audits = getMockStore().audit_log.length;
    const result = await setStaffStatusAction({
      id,
      status: "SUSPENDED",
      reason: " ",
      updatedAt: staff.updatedAt,
      idempotencyKey: crypto.randomUUID(),
    });
    expect(result).toMatchObject({ resultCode: 422, fieldErrors: { reason: expect.any(String) } });
    expect(getMockStore().audit_log.length).toBe(audits);
  });

  it("say when someone else changed the record first", async () => {
    const id = idOf("brian.otieno");
    const staff = (await loadStaffAction(id)).data!;
    const edit = (lastName: string) =>
      updateStaffAction({
        id,
        firstName: staff.firstName,
        middleName: "",
        lastName,
        email: "",
        phone: "",
        updatedAt: staff.updatedAt,
        idempotencyKey: crypto.randomUUID(),
      });
    expect((await edit("Otieno-Were")).success).toBe(true);
    expect(await edit("Again")).toMatchObject({
      resultCode: 409,
      message: "Changed by someone else. Review the latest details and try again.",
    });
  });

  it("show a refusal with the BFF's code", async () => {
    const self = (await loadStaffAction(idOf("ian.mugo"))).data!;
    const result = await setStaffStatusAction({
      id: self.id,
      status: "SUSPENDED",
      reason: "Testing",
      updatedAt: self.updatedAt,
      idempotencyKey: crypto.randomUUID(),
    });
    expect(result.message).toMatch(/\(SELF_ACCESS\)$/);
  });
});
