import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { ApiTransportError } from "@/lib/api/live-transport";
import { createConfigApi } from "./api";

const clientAnswering = (answer: () => Promise<unknown>) =>
  ({ request: vi.fn(answer) }) as unknown as ApiClient;

describe("createConfigApi writes", () => {
  it("return the saved row's id", async () => {
    const api = createConfigApi(
      clientAnswering(async () => ({ success: true, payload: { id: 12, code: "X" } })),
      "token"
    );
    expect(await api.createFeePlan({ code: "X", name: "X", currencyId: 1 })).toEqual({
      ok: true,
      id: 12,
    });
  });

  it("return the service's refusal with its field errors", async () => {
    const body = JSON.stringify({
      message: "Invalid input format.",
      errors: { url: "must match", status: "must not be blank" },
      errorCode: "VALIDATION_FAILED",
    });
    const api = createConfigApi(
      clientAnswering(async () => {
        throw new ApiTransportError("http", "Invalid input format. (VALIDATION_FAILED)", 400, {
          body,
        });
      }),
      "token"
    );
    expect(await api.updateWebhook(1, 2, { url: "http://x", status: "" })).toEqual({
      ok: false,
      status: 400,
      message: "Invalid input format. (VALIDATION_FAILED)",
      fieldErrors: { url: "must match", status: "must not be blank" },
      code: "VALIDATION_FAILED",
    });
  });

  it("read a plain-text refusal (an IllegalArgumentException) as a message only", async () => {
    const api = createConfigApi(
      clientAnswering(async () => {
        throw new ApiTransportError("http", "maxAmount must not be below minAmount", 400, {
          body: JSON.stringify({ errors: "maxAmount must not be below minAmount" }),
        });
      }),
      "token"
    );
    expect(
      await api.createService(1, {
        serviceCode: "S",
        notifyCustomer: true,
        minAmount: "10",
        maxAmount: "5",
      })
    ).toMatchObject({
      ok: false,
      message: "maxAmount must not be below minAmount",
      fieldErrors: {},
    });
  });

  it("treat a delete's empty 204 as done", async () => {
    const api = createConfigApi(
      clientAnswering(async () => undefined),
      "token"
    );
    expect(await api.deleteTier(1, 2)).toEqual({ ok: true, id: null });
  });
});
