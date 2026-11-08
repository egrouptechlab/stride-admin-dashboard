/**
 * Typed client for users, roles, permissions, role grants, pipelines and lookup tables.
 *
 * `create*Api(client, token)` maps API DTOs into view models and is what tests
 * exercise directly; the exported singleton binds it to the signed-in session
 * for Server Components. Responses are envelope-validated with Zod; the API
 * applies permission and pillar-scope filtering and masks sensitive fields.
 */
import type { SortState } from "@/components/data-table/sorting";
import type { ApiClient } from "@/lib/api/client";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { listParams } from "@/lib/api/list";
import { withSessionApi } from "@/lib/api/session-api";
import {
  accessCatalogSchema,
  accessMatrixSchema,
  permissionListSchema,
  permissionMutationSchema,
  pillarCatalogSchema,
  roleInputSchema,
  roleListSchema,
  roleMutationSchema,
  rolePermissionListSchema,
  rolePermissionMutationSchema,
  roleSchema,
  userListSchema,
  userMutationSchema,
  userRoleListSchema,
  userRoleMutationSchema,
  rolePermissionInputSchema,
  userRoleInputSchema,
  pipelineListSchema,
  stageListSchema,
  pipelineMutationSchema,
  stageMutationSchema,
  lookupListSchema,
  lookupMutationSchema,
  type LookupTable,
} from "./schemas";
import type { z } from "zod";

export type UserView = z.infer<typeof userListSchema>["data"] extends infer T
  ? NonNullable<T> extends { items: (infer U)[] }
    ? U
    : never
  : never;
export type RoleView = z.infer<typeof roleSchema>;

/** The parts of a grant or role-assignment link that decide how to switch it. */
export type LinkState = { id: number; status: string; is_deleted: boolean };
/** A link that currently confers access. */
export const isLiveLink = (link: LinkState) => link.status === "ACTIVE" && !link.is_deleted;
export type PermissionView = NonNullable<
  z.infer<typeof permissionListSchema>["data"]
>["items"][number];
export type UserRoleView = NonNullable<z.infer<typeof userRoleListSchema>["data"]>["items"][number];
export type RolePermissionView = NonNullable<
  z.infer<typeof rolePermissionListSchema>["data"]
>["items"][number];
export type PipelineView = NonNullable<z.infer<typeof pipelineListSchema>["data"]>["items"][number];
export type StageView = NonNullable<z.infer<typeof stageListSchema>["data"]>["items"][number];
export type LookupView = NonNullable<z.infer<typeof lookupListSchema>["data"]>["items"][number];
export type AdminPage<T> = {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
};
function required<T>(result: { success: boolean; data: T | null; message: string }): T {
  if (!result.success || result.data === null) throw new Error(result.message);
  return result.data;
}
type UserListQuery = {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  /** A displayed column to sort by, mapped to an API field. */
  sort?: SortState;
};
/** The staff table's column ids and the API fields they sort by. */
export const USER_SORT_KEYS: Record<string, string> = {
  staff: "first_name,last_name",
  username: "username",
  email: "email",
  phone: "phone_number",
  roles: "role_names",
  scope: "scope_names",
  status: "status",
  updated: "updated_at",
};
/**
 * Where each lookup is served. Most have their own resource on the backend; case types and
 * business sectors are fixed lists there (read from `/references`), so they stay on the
 * mock's generic route.
 */
const LOOKUP_RESOURCES: Partial<
  Record<LookupTable, { path: string; list: ApiRouteTemplate; restore: ApiRouteTemplate }>
> = {
  pillar: { path: "/pillars", list: "/pillars", restore: "/pillars/:id/restore" },
  county: { path: "/counties", list: "/counties", restore: "/counties/:id/restore" },
  sub_county: {
    path: "/sub-counties",
    list: "/sub-counties",
    restore: "/sub-counties/:id/restore",
  },
  ward: { path: "/wards", list: "/wards", restore: "/wards/:id/restore" },
  donor: { path: "/donors", list: "/donors", restore: "/donors/:id/restore" },
  partner_institution: {
    path: "/partner-institutions",
    list: "/partner-institutions",
    restore: "/partner-institutions/:id/restore",
  },
  activity_type_definition: {
    path: "/activity-types",
    list: "/activity-types",
    restore: "/activity-types/:id/restore",
  },
  activity_topic: {
    path: "/activity-topics",
    list: "/activity-topics",
    restore: "/activity-topics/:id/restore",
  },
};
function lookupRoute(table: LookupTable) {
  const resource = LOOKUP_RESOURCES[table];
  if (!resource)
    return {
      path: `/lookups/${table}`,
      list: "/lookups/:table" as ApiRouteTemplate,
      item: (id: number) => `/lookups/${table}/${id}`,
      itemTemplate: "/lookups/:table/:id" as ApiRouteTemplate,
      restore: undefined,
    };
  return {
    path: resource.path,
    list: resource.list,
    item: (id: number) => `${resource.path}/${id}`,
    itemTemplate: `${resource.list}/:id` as ApiRouteTemplate,
    restore: resource.restore,
  };
}

export function createAdminApi(client: ApiClient, token: string) {
  const collect = async <T>(fetchPage: (page: number) => Promise<AdminPage<T>>) => {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      const result = await fetchPage(page);
      items.push(...result.items);
      if (page >= result.totalPages) return items;
    }
  };
  const getAll = async <T>(
    path: "/admin/roles" | "/admin/permissions" | "/admin/role-assignments",
    schema: z.ZodType<{ success: boolean; data: AdminPage<T> | null; message: string }>,
    query: Record<string, string | number | boolean | undefined> = {}
  ) => {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      const result = required(
        await client.request(
          {
            method: "GET",
            path,
            routeTemplate: path,
            token,
            query: { ...query, page, pageSize: 100 },
          },
          schema
        )
      );
      items.push(...result.items);
      if (page >= result.totalPages) return items;
    }
  };

  /**
   * Switches a role-permission grant or a user's role assignment on or off, following the
   * backend's rules for link resources: create a link that doesn't exist yet (never a second
   * one), restore a deleted link, and otherwise change only its `status`. Returns undefined
   * when the link is already as asked, so nothing is sent.
   */
  async function setLink<T extends { success: boolean; data: { status: string } | null }>(
    base: "/admin/permission-grants" | "/admin/role-assignments",
    schema: z.ZodType<T>,
    link: LinkState | undefined,
    enabled: boolean,
    create: Record<string, unknown>
  ): Promise<T | undefined> {
    const send = (
      method: "POST" | "PATCH",
      path: string,
      routeTemplate: ApiRouteTemplate,
      body?: unknown
    ) => client.request({ method, path, routeTemplate, token, body }, schema);
    const setStatus = (id: number, status: "ACTIVE" | "INACTIVE") =>
      send("PATCH", `${base}/${id}`, `${base}/:id`, { status });
    if (!enabled) return link && isLiveLink(link) ? setStatus(link.id, "INACTIVE") : undefined;
    if (!link) return send("POST", base, base, create);
    if (link.is_deleted) {
      const restored = await send("POST", `${base}/${link.id}/restore`, `${base}/:id/restore`);
      // A restored link keeps the status it had; switch it on if it was off.
      if (!restored.success || restored.data?.status === "ACTIVE") return restored;
      return setStatus(link.id, "ACTIVE");
    }
    return link.status === "ACTIVE" ? undefined : setStatus(link.id, "ACTIVE");
  }

  return {
    /** One page of staff, each with their role grants; the API filters, searches and sorts. */
    async users(query: UserListQuery = {}) {
      return required(
        await client.request(
          {
            method: "GET",
            path: "/admin/users",
            routeTemplate: "/admin/users",
            token,
            query: listParams(
              {
                page: query.page ?? 1,
                pageSize: query.pageSize ?? 25,
                search: query.search,
                sort: query.sort,
                include: "roles",
                filters: { status: query.status },
              },
              USER_SORT_KEYS
            ),
          },
          userListSchema
        )
      );
    },
    /** The roles, permissions and every grant for the access grid, in one call. */
    async matrix() {
      return required(
        await client.request(
          {
            method: "GET",
            path: "/admin/permissions",
            routeTemplate: "/admin/permissions",
            token,
            query: { catalog: "matrix" },
          },
          accessMatrixSchema
        )
      );
    },
    /** The roles, pillars and counts the Users screen shows, in one call. */
    async access() {
      return required(
        await client.request(
          {
            method: "GET",
            path: "/admin/users",
            routeTemplate: "/admin/users",
            token,
            query: { catalog: "access" },
          },
          accessCatalogSchema
        )
      );
    },
    roles: () => getAll("/admin/roles", roleListSchema),
    permissions: () => getAll("/admin/permissions", permissionListSchema),
    /** Role assignments, deleted ones included so they can be restored; one user's when `userId` is given. */
    userRoles: (userId?: number) =>
      getAll("/admin/role-assignments", userRoleListSchema, { includeDeleted: true, userId }),
    async pillars() {
      return required(
        await client.request(
          {
            method: "GET",
            path: "/admin/users",
            routeTemplate: "/admin/users",
            token,
            query: { catalog: "pillars" },
          },
          pillarCatalogSchema
        )
      );
    },
    /** Active pillars the caller can configure a pipeline for. */
    async pipelinePillars() {
      return required(
        await client.request(
          {
            method: "GET",
            path: "/admin/pipelines/pillars",
            routeTemplate: "/admin/pipelines/pillars",
            token,
          },
          pillarCatalogSchema
        )
      );
    },
    pipelines(query: { page?: number; pageSize?: number } = {}) {
      return client
        .request(
          {
            method: "GET",
            path: "/admin/pipelines",
            routeTemplate: "/admin/pipelines",
            token,
            query: { page: query.page ?? 1, pageSize: query.pageSize ?? 100 },
          },
          pipelineListSchema
        )
        .then(required);
    },
    stages(pipelineId: number, query: { page?: number; pageSize?: number } = {}) {
      return client
        .request(
          {
            method: "GET",
            path: `/admin/pipelines/${pipelineId}/stages`,
            routeTemplate: "/admin/pipelines/:id/stages",
            token,
            query: { page: query.page ?? 1, pageSize: query.pageSize ?? 100 },
          },
          stageListSchema
        )
        .then(required);
    },
    /** Every pipeline with its stages in order, in one call per 100 pipelines. */
    allPipelines() {
      return collect((page) =>
        client
          .request(
            {
              method: "GET",
              path: "/admin/pipelines",
              routeTemplate: "/admin/pipelines",
              token,
              query: { page, pageSize: 100, include: "stages" },
            },
            pipelineListSchema
          )
          .then(required)
      );
    },
    allStages(pipelineId: number) {
      return collect((page) =>
        client
          .request(
            {
              method: "GET",
              path: `/admin/pipelines/${pipelineId}/stages`,
              routeTemplate: "/admin/pipelines/:id/stages",
              token,
              query: { page, pageSize: 100 },
            },
            stageListSchema
          )
          .then(required)
      );
    },
    pipeline(id: number) {
      return client.request(
        {
          method: "GET",
          path: `/admin/pipelines/${id}`,
          routeTemplate: "/admin/pipelines/:id",
          token,
        },
        pipelineMutationSchema
      );
    },
    createPipeline(body: {
      pillar_id: number;
      name: string;
      first_stage: string;
      last_stage: string;
    }) {
      return client.request(
        {
          method: "POST",
          path: "/admin/pipelines",
          routeTemplate: "/admin/pipelines",
          token,
          body,
        },
        pipelineMutationSchema
      );
    },
    stageCommand(
      pipelineId: number,
      body:
        | { action: "ADD"; name: string; position: number }
        | { action: "RENAME"; stageId: number; name: string }
        | { action: "MOVE"; stageId: number; direction: "UP" | "DOWN" }
        | { action: "REMOVE"; stageId: number }
    ) {
      return client.request(
        {
          method: "PATCH",
          path: `/admin/pipelines/${pipelineId}`,
          routeTemplate: "/admin/pipelines/:id",
          token,
          query: { operation: "stage" },
          body,
        },
        stageMutationSchema
      );
    },
    lookupList(
      table: LookupTable,
      query: {
        page?: number;
        pageSize?: number;
        search?: string;
        parentId?: number;
        status?: string;
      } = {}
    ) {
      const relation =
        table === "sub_county" ? "county_id" : table === "ward" ? "sub_county_id" : undefined;
      const route = lookupRoute(table);
      return client
        .request(
          {
            method: "GET",
            path: route.path,
            routeTemplate: route.list,
            token,
            query: {
              page: query.page ?? 1,
              pageSize: query.pageSize ?? 25,
              search: query.search,
              ...(relation && query.parentId ? { [relation]: query.parentId } : {}),
              status: query.status,
              includeDeleted: true,
            },
          },
          lookupListSchema
        )
        .then(required);
    },
    /** Every row of a lookup, deleted ones included, one page of 100 at a time. */
    allLookupRows(table: LookupTable) {
      return collect((page) => this.lookupList(table, { page, pageSize: 100 }));
    },
    createLookup(table: LookupTable, body: Record<string, unknown>) {
      const route = lookupRoute(table);
      return client.request(
        { method: "POST", path: route.path, routeTemplate: route.list, token, body },
        lookupMutationSchema
      );
    },
    updateLookup(table: LookupTable, id: number, body: Record<string, unknown>) {
      const route = lookupRoute(table);
      return client.request(
        {
          method: "PATCH",
          path: route.item(id),
          routeTemplate: route.itemTemplate,
          token,
          body,
        },
        lookupMutationSchema
      );
    },
    /**
     * Switches a lookup row on or off. Off sets its status to INACTIVE; on restores it first
     * when it was deleted, then sets ACTIVE if it isn't already.
     */
    async setLookupActive(table: LookupTable, id: number, active: boolean, deleted: boolean) {
      const route = lookupRoute(table);
      if (active && deleted && route.restore) {
        const restored = await client.request(
          {
            method: "POST",
            path: `${route.item(id)}/restore`,
            routeTemplate: route.restore,
            token,
          },
          lookupMutationSchema
        );
        if (!restored.success || restored.data?.status === "ACTIVE") return restored;
      }
      // The older generic route still keeps `is_deleted` and status together.
      const legacy = route.restore ? {} : { is_deleted: !active };
      return this.updateLookup(table, id, { status: active ? "ACTIVE" : "INACTIVE", ...legacy });
    },
    createUser(body: {
      first_name: string;
      middle_name?: string;
      last_name: string;
      username: string;
      email?: string;
      phone_number?: string;
    }) {
      return client.request(
        { method: "POST", path: "/admin/users", routeTemplate: "/admin/users", token, body },
        userMutationSchema
      );
    },
    updateUser(
      id: number,
      body: {
        first_name: string;
        middle_name?: string | null;
        last_name: string;
        email?: string | null;
        phone_number?: string | null;
        status?: string;
      }
    ) {
      return client.request(
        {
          method: "PATCH",
          path: `/admin/users/${id}`,
          routeTemplate: "/admin/users/:id",
          token,
          body: Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)),
        },
        userMutationSchema
      );
    },
    createRole(body: z.input<typeof roleInputSchema>) {
      return client.request(
        { method: "POST", path: "/admin/roles", routeTemplate: "/admin/roles", token, body },
        roleMutationSchema
      );
    },
    updateRole(id: number, body: { name: string; description?: string | null }) {
      return client.request(
        {
          method: "PATCH",
          path: `/admin/roles/${id}`,
          routeTemplate: "/admin/roles/:id",
          token,
          body,
        },
        roleMutationSchema
      );
    },
    createPermission(body: { code: string; module: string; name: string; description?: string }) {
      return client.request(
        {
          method: "POST",
          path: "/admin/permissions",
          routeTemplate: "/admin/permissions",
          token,
          body,
        },
        permissionMutationSchema
      );
    },
    /** Assigns or revokes a role; `existing` is the user's current link for that role and pillar. */
    setUserRole(input: z.input<typeof userRoleInputSchema>, existing?: LinkState) {
      return setLink("/admin/role-assignments", userRoleMutationSchema, existing, input.enabled, {
        user_id: input.userId,
        role_id: input.roleId,
        pillar_id: input.pillarId,
      });
    },
    /** Grants or removes a role's permission; `existing` is the matrix's link for the pair. */
    setRolePermission(input: z.input<typeof rolePermissionInputSchema>, existing?: LinkState) {
      return setLink(
        "/admin/permission-grants",
        rolePermissionMutationSchema,
        existing,
        input.enabled,
        {
          role_id: input.roleId,
          permission_id: input.permissionId,
        }
      );
    },
  };
}
function bound() {
  return withSessionApi(createAdminApi);
}
export const adminApi = {
  users: async (query?: UserListQuery) => (await bound()).users(query),
  roles: async () => (await bound()).roles(),
  permissions: async () => (await bound()).permissions(),
  userRoles: async (userId?: number) => (await bound()).userRoles(userId),
  pillars: async () => (await bound()).pillars(),
  access: async () => (await bound()).access(),
  matrix: async () => (await bound()).matrix(),
};
