import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRequest, ApiRouteTemplate } from "../api/transport";

/** A request as the backend's master-data routes take it, signed in as the System Administrator. */
const call = (
  method: ApiRequest<unknown>["method"],
  path: string,
  routeTemplate: ApiRouteTemplate,
  extra: Partial<ApiRequest<unknown>> = {}
) =>
  handleMockRequest({
    method,
    path,
    routeTemplate,
    correlationId: "master-data",
    token: issueMockToken(1),
    ...extra,
  });
type Page = { items: Record<string, unknown>[]; totalItems: number };

beforeEach(() => resetMockStore());

describe("master-data routes in the mock", () => {
  it("lists, creates, deletes and restores a lookup through its own resource", async () => {
    const county = getMockStore().county[0];
    const list = await call("GET", "/sub-counties", "/sub-counties", {
      query: { county_id: county.id },
    });
    expect(list.resultCode).toBe(200);
    const items = (list.data as Page).items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((row) => row.county_id === county.id)).toBe(true);

    const created = await call("POST", "/sub-counties", "/sub-counties", {
      body: { name: "Alias test", county_id: county.id },
    });
    expect(created.resultCode).toBe(201);
    const id = (created.data as { id: number }).id;
    const row = () => getMockStore().sub_county.find((item) => item.id === id)!;

    // PATCH changes fields and status only; deleting has its own route.
    expect(
      (
        await call("PATCH", `/sub-counties/${id}`, "/sub-counties/:id", {
          body: { is_deleted: true },
        })
      ).resultCode
    ).toBe(422);
    expect((await call("DELETE", `/sub-counties/${id}`, "/sub-counties/:id")).resultCode).toBe(200);
    expect(row().is_deleted).toBe(true);
    expect(
      (await call("POST", `/sub-counties/${id}/restore`, "/sub-counties/:id/restore")).resultCode
    ).toBe(200);
    expect(row()).toMatchObject({ is_deleted: false, status: "ACTIVE" });
  });

  it("serves the pillar row at /pillars/:id without touching the pillar-scoped routes", async () => {
    const pillar = getMockStore().pillar[0];
    const list = await call("GET", "/pillars", "/pillars");
    expect((list.data as Page).items.some((row) => row.code === pillar.code)).toBe(true);
    const renamed = await call("PATCH", `/pillars/${pillar.id}`, "/pillars/:id", {
      body: { name: "Renamed pillar" },
    });
    expect(renamed.resultCode).toBe(200);
    expect(getMockStore().pillar[0].name).toBe("Renamed pillar");
    // The same path under the pillar-scoped template is still the pillar's register.
    const scoped = await call("GET", `/pillars/${pillar.code.toLowerCase()}`, "/pillars/:pillar");
    expect(scoped.resultCode).not.toBe(404);
    // A template that doesn't fit the path is refused.
    expect((await call("GET", "/pillars", "/pillars/:id")).resultCode).toBe(404);
  });

  it("serves pipeline pillars, a pipeline's stages and upper-case stage commands", async () => {
    const pillars = await call("GET", "/admin/pipelines/pillars", "/admin/pipelines/pillars");
    expect(pillars.resultCode).toBe(200);
    expect(Array.isArray(pillars.data)).toBe(true);
    const pipeline = getMockStore().pipeline_definition.find((row) => !row.is_deleted)!;
    const stages = await call(
      "GET",
      `/admin/pipelines/${pipeline.id}/stages`,
      "/admin/pipelines/:id/stages"
    );
    const steps = (stages.data as Page).items.map((row) => row.step_no as number);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    const command = (body: Record<string, unknown>) =>
      call("PATCH", `/admin/pipelines/${pipeline.id}`, "/admin/pipelines/:id", {
        query: { operation: "stage" },
        body,
      });
    expect((await command({ action: "add", name: "Lower case", position: 1 })).resultCode).toBe(
      422
    );
    expect((await command({ action: "ADD", name: "Upper case", position: 1 })).resultCode).toBe(
      201
    );
  });

  it("serves partner professionals with an upper-case profession_type", async () => {
    const list = await call("GET", "/admin/professionals", "/admin/professionals", {
      query: { profession_type: "TRAINER" },
    });
    const items = (list.data as Page).items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((row) => row.profession_type === "TRAINER")).toBe(true);
    expect(items.every((row) => !("provider_type" in row))).toBe(true);
    const created = await call("POST", "/admin/professionals", "/admin/professionals", {
      body: { first_name: "Amani", last_name: "Otieno", profession_type: "MEDIATOR" },
    });
    expect(created.resultCode).toBe(201);
    expect(created.data).toMatchObject({ profession_type: "MEDIATOR" });
  });

  it("deletes and restores a donor, refusing one that still has projects", async () => {
    const funded = getMockStore().donor.find((row) =>
      getMockStore().project.some((project) => !project.is_deleted && project.donor_id === row.id)
    )!;
    expect((await call("DELETE", `/donors/${funded.id}`, "/donors/:id")).resultCode).toBe(422);
    const created = await call("POST", "/donors", "/donors", { body: { name: "Alias donor" } });
    const donor = getMockStore().donor.find(
      (row) => row.id === (created.data as { id: number }).id
    )!;
    expect((await call("DELETE", `/donors/${donor.id}`, "/donors/:id")).resultCode).toBe(200);
    expect(donor.is_deleted).toBe(true);
    expect(
      (await call("POST", `/donors/${donor.id}/restore`, "/donors/:id/restore")).resultCode
    ).toBe(200);
    expect(donor.is_deleted).toBe(false);
  });
});
