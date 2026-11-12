import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

const SUPERVISOR = "daniel.kiprop";
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Paybill = {
  id: number;
  shortcode: string;
  status: string;
  status_description: string | null;
  linked_merchants: number;
  reference_code_length: number | null;
  updated_at: string;
};
type Provider = {
  id: number;
  code: string;
  name: string;
  status: string;
  updated_at: string;
  paybills: Paybill[];
};

function call(
  method: "GET" | "POST",
  path: string,
  routeTemplate: ApiRouteTemplate,
  as: string,
  body?: unknown
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    body,
    idempotencyKey: method === "POST" ? crypto.randomUUID() : undefined,
    correlationId: "providers-test",
    token: issueMockToken(idOf(as)),
  });
}
const providers = async (as = "faith.njeri") =>
  (await call("GET", "/collections/providers", "/collections/providers", as)).data as Provider[];
const paybill = async (shortcode: string) =>
  (await providers())
    .flatMap((provider) => provider.paybills)
    .find((row) => row.shortcode === shortcode)!;
const setPaybill = async (
  shortcode: string,
  status: string,
  reason: string,
  as = SUPERVISOR,
  updatedAt?: string
) => {
  const row = await paybill(shortcode);
  return call(
    "POST",
    `/collections/paybills/${row.id}/status`,
    "/collections/paybills/:id/status",
    as,
    {
      status,
      reason,
      updated_at: updatedAt ?? row.updated_at,
    }
  );
};

beforeEach(() => resetMockStore());

describe("GET /collections/providers (COL-06)", () => {
  it("lists providers with their paybills, linked merchants and reference length", async () => {
    const list = await providers();
    expect(list.map((provider) => provider.name)).toEqual(["Safaricom M-Pesa", "Airtel Money"]);
    expect(await paybill("400200")).toMatchObject({
      linked_merchants: 2,
      reference_code_length: 9,
    });
    expect(await paybill("500100")).toMatchObject({
      linked_merchants: 0,
      reference_code_length: null,
    });
  });

  it("never returns credentials, endpoints or limits", async () => {
    expect(JSON.stringify(await providers())).not.toMatch(
      /secret|password|endpoint|consumer|key|limit/i
    );
  });

  it("is open to anyone with psp.collection.view, like an auditor", async () => {
    expect((await providers("samuel.kariuki")).length).toBe(2);
    expect(
      (await call("GET", "/collections/providers", "/collections/providers", "mercy.wambui"))
        .resultCode
    ).toBe(403);
  });
});

describe("disabling and re-enabling (supervisor)", () => {
  it("disables a paybill with its reason, and re-enables it with another", async () => {
    expect(
      (await setPaybill("400300", "DISABLED", "Safaricom maintenance tonight")).resultCode
    ).toBe(200);
    expect(await paybill("400300")).toMatchObject({
      status: "DISABLED",
      status_description: "Safaricom maintenance tonight",
    });
    expect((await setPaybill("400300", "ACTIVE", "Maintenance finished")).resultCode).toBe(200);
    expect((await paybill("400300")).status).toBe("ACTIVE");
    expect(
      getMockStore().audit_log.filter((row) => row.action === "PAYBILL_STATUS_CHANGED")
    ).toHaveLength(2);
  });

  it("disables a provider, leaving its paybills' own statuses alone", async () => {
    const [mpesa] = await providers();
    const reply = await call(
      "POST",
      `/collections/providers/${mpesa.id}/status`,
      "/collections/providers/:id/status",
      SUPERVISOR,
      {
        status: "DISABLED",
        reason: "Provider outage",
        updated_at: mpesa.updated_at,
      }
    );
    expect(reply.resultCode).toBe(200);
    const [after] = await providers();
    expect(after.status).toBe("DISABLED");
    expect(after.paybills.find((row) => row.shortcode === "400200")!.status).toBe("ACTIVE");
  });

  it("refuses no change, a missing reason and an old version", async () => {
    expect(await setPaybill("400200", "ACTIVE", "Already on")).toMatchObject({
      resultCode: 422,
      errorCode: "NO_CHANGE",
    });
    expect((await setPaybill("400200", "DISABLED", "")).resultCode).toBe(422);
    expect(
      await setPaybill("400200", "DISABLED", "Outage", SUPERVISOR, "2020-01-01T00:00:00Z")
    ).toMatchObject({
      resultCode: 409,
      errorCode: "STALE_VERSION",
    });
  });

  it("is refused without psp.provider.manage", async () => {
    expect((await setPaybill("400200", "DISABLED", "Agent trying", "faith.njeri")).resultCode).toBe(
      403
    );
  });
});
