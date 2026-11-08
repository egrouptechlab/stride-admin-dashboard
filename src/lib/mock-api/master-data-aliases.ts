import type { ApiRequest, ApiRouteTemplate } from "../api/transport";
import { envelope } from "./core";
import type { ApiEnvelope } from "@/types/api";
import type { TableName } from "@/types/db";

/**
 * Serves the backend's master-data routes from the mock's older internal routes, so its
 * validation, permission and audit rules apply unchanged:
 *
 * - `/pillars`, `/counties`, `/sub-counties`, `/wards`, `/partner-institutions`,
 *   `/activity-types`, `/activity-topics` → `/lookups/:table`
 * - `DELETE /x/:id` and `POST /x/:id/restore` (lookups and donors) → a PATCH of `is_deleted`
 * - `/admin/pipelines/pillars` and `/admin/pipelines/:id/stages` → the pipeline catalogue and
 *   stage list
 * - `/admin/professionals` → `/admin/providers`, renaming `provider_type` to `profession_type`
 */
export interface Alias {
  request: ApiRequest<unknown>;
  /** Reshapes the internal route's reply as the backend's route returns it. */
  reply?: (response: ApiEnvelope<unknown>) => ApiEnvelope<unknown>;
}

const LOOKUPS: Record<string, TableName> = {
  pillars: "pillar",
  counties: "county",
  "sub-counties": "sub_county",
  wards: "ward",
  "partner-institutions": "partner_institution",
  "activity-types": "activity_type_definition",
  "activity-topics": "activity_topic",
};
/** Pillar rows are aliased only through their own templates, never the pillar-scoped routes. */
const PILLAR_TEMPLATES: ApiRouteTemplate[] = ["/pillars", "/pillars/:id", "/pillars/:id/restore"];

type Body = Record<string, unknown>;
const isBody = (value: unknown): value is Body =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** A DELETE becomes a soft delete and a restore un-deletes; PATCH may not touch `is_deleted`. */
function softDelete(
  request: ApiRequest<unknown>,
  path: string,
  routeTemplate: ApiRouteTemplate,
  restoring: boolean
): ApiRequest<unknown> | ApiEnvelope<unknown> {
  if (restoring) {
    if (request.method !== "POST" || request.body !== undefined) return envelope(422);
    return { ...request, method: "PATCH", path, routeTemplate, body: { is_deleted: false } };
  }
  if (request.method === "DELETE") {
    if (request.body !== undefined) return envelope(422);
    return { ...request, method: "PATCH", path, routeTemplate, body: { is_deleted: true } };
  }
  if (request.method === "PATCH" && isBody(request.body) && "is_deleted" in request.body)
    return envelope(422, null, "Use DELETE or restore");
  return { ...request, path, routeTemplate };
}

function lookupAlias(request: ApiRequest<unknown>, parts: string[]): Alias | ApiEnvelope<unknown> {
  const table = LOOKUPS[parts[0]];
  const [, idText, action] = parts;
  const restoring = action === "restore";
  if (parts.length > (restoring ? 3 : 2) || (action && !restoring)) return envelope(404);
  const path = idText ? `/lookups/${table}/${idText}` : `/lookups/${table}`;
  const next = softDelete(
    request,
    path,
    idText ? "/lookups/:table/:id" : "/lookups/:table",
    restoring
  );
  return "resultCode" in next ? next : { request: next };
}

function donorAlias(
  request: ApiRequest<unknown>,
  parts: string[]
): Alias | ApiEnvelope<unknown> | undefined {
  const restoring = parts[2] === "restore";
  if (!(request.method === "DELETE" || restoring) || !parts[1]) return undefined;
  const next = softDelete(request, `/donors/${parts[1]}`, "/donors/:id", restoring);
  return "resultCode" in next ? next : { request: next };
}

function pipelineAlias(request: ApiRequest<unknown>, parts: string[]): Alias | undefined {
  if (request.routeTemplate === "/admin/pipelines/pillars")
    return {
      request: {
        ...request,
        path: "/admin/pipelines",
        routeTemplate: "/admin/pipelines",
        query: { catalog: "pillars" },
      },
    };
  if (request.routeTemplate === "/admin/pipelines/:id/stages")
    return {
      request: {
        ...request,
        path: "/admin/pipelines",
        routeTemplate: "/admin/pipelines",
        query: {
          page: request.query?.page,
          pageSize: request.query?.pageSize,
          table: "stage_definition",
          pipeline_id: parts[2],
          sortBy: "step_no",
        },
      },
    };
  return undefined;
}

/** `profession_type` (upper case) on the backend is `provider_type` (lower case) in the mock. */
function professionalAlias(request: ApiRequest<unknown>, parts: string[]): Alias {
  const toMock = (value: unknown) => (typeof value === "string" ? value.toLowerCase() : value);
  const body = isBody(request.body) ? { ...request.body } : request.body;
  if (isBody(body) && "profession_type" in body) {
    body.provider_type = toMock(body.profession_type);
    delete body.profession_type;
  }
  const query = { ...request.query };
  if (query.profession_type !== undefined) {
    query.provider_type = toMock(query.profession_type) as string;
    delete query.profession_type;
  }
  const toBackend = (row: unknown) => {
    if (!isBody(row) || !("provider_type" in row)) return row;
    const { provider_type, ...rest } = row;
    return { ...rest, profession_type: String(provider_type).toUpperCase() };
  };
  return {
    request: {
      ...request,
      path: parts[2] ? `/admin/providers/${parts[2]}` : "/admin/providers",
      routeTemplate: parts[2] ? "/admin/providers/:id" : "/admin/providers",
      query,
      body,
    },
    reply: (response) => {
      const data = response.data;
      if (isBody(data) && Array.isArray(data.items))
        return { ...response, data: { ...data, items: data.items.map(toBackend) } };
      return { ...response, data: toBackend(data) };
    },
  };
}

/** The internal request a master-data route is served by, an error, or undefined for others. */
export function masterDataAlias(
  request: ApiRequest<unknown>,
  pathname: string
): Alias | ApiEnvelope<unknown> | undefined {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "pillars" && !PILLAR_TEMPLATES.includes(request.routeTemplate)) return undefined;
  if (LOOKUPS[parts[0]]) return lookupAlias(request, parts);
  if (parts[0] === "donors") return donorAlias(request, parts);
  if (parts[0] === "admin" && parts[1] === "pipelines") return pipelineAlias(request, parts);
  if (parts[0] === "admin" && parts[1] === "professionals")
    return professionalAlias(request, parts);
  return undefined;
}
