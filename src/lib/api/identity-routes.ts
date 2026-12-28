/**
 * The portal routes identity-service serves itself when `IDENTITY_API_BASE_URL` is set
 * (stride-identity-service: AuthController, UserController, RoleCatalogueController,
 * Merchant*Controller, AuditLogController, ReferenceDeliveryController). Merchant setup routes stay out: Collection
 * and Payout own that setup (ONB-07/08) and identity has no `/features` route (ONB-06).
 */
export const IDENTITY_ROUTE_TEMPLATES = new Set<string>([
  "/auth/login",
  "/auth/otp/verify",
  "/auth/otp/resend",
  "/auth/refresh",
  "/auth/logout",
  "/auth/me",
  "/auth/change-password",
  "/users",
  "/users/:id",
  "/users/:id/status",
  "/users/:id/roles",
  "/users/:id/roles/:roleCode",
  "/users/:id/channel-access",
  "/users/:id/reset-credentials",
  "/roles",
  "/roles/:code",
  "/roles/:code/permissions",
  "/roles/:code/permissions/:permissionCode",
  "/merchants",
  "/merchants/options",
  "/merchants/board",
  "/merchants/:id",
  "/merchants/:id/addresses",
  "/merchants/:id/people",
  "/merchants/:id/people/:linkId",
  "/merchants/:id/documents",
  "/merchants/:id/documents/:docId/file",
  "/merchants/:id/documents/:docId/review",
  "/merchants/:id/checks",
  "/merchants/:id/kyb",
  "/merchants/:id/resync",
  "/merchants/:id/users",
  "/merchants/:id/users/:userId",
  "/merchants/:id/users/:userId/status",
  "/merchants/:id/users/:userId/portal-access",
  "/merchants/:id/users/:userId/unlock",
  "/merchants/:id/users/:userId/password-change",
  "/merchants/:id/users/:userId/resend-credentials",
  "/merchants/:id/api-clients",
  "/merchants/:id/api-clients/:clientId",
  "/merchants/:id/api-clients/:clientId/rotate",
  "/merchants/:id/api-clients/:clientId/status",
  "/audit-logs",
  "/audit-logs/options",
  "/audit-logs/:id",
  "/reference/currencies/:code/deliver",
  "/reference/countries/:code/deliver",
]);

/** Whether identity-service answers this route template. */
export const identityOwns = (routeTemplate: string) => IDENTITY_ROUTE_TEMPLATES.has(routeTemplate);

/** Whether this deployment talks to identity-service directly. */
export const identityMode = (env: NodeJS.ProcessEnv = process.env) =>
  Boolean(env.IDENTITY_API_BASE_URL);

/**
 * Whether KYB documents may be recorded as test references (metadata and a placeholder URL, no
 * file bytes) while no document storage is connected: in development, or where a sandbox opts in
 * with `IDENTITY_TEST_DOCUMENTS=true`. Never a substitute for real storage in production.
 */
export const testDocumentsAllowed = (env: NodeJS.ProcessEnv = process.env) =>
  identityMode(env) && (env.NODE_ENV !== "production" || env.IDENTITY_TEST_DOCUMENTS === "true");

/**
 * Whether the sign-in page lists identity's seeded test accounts and their shared password: in
 * development, or where a sandbox opts in with `IDENTITY_TEST_LOGINS=true`. Never in production,
 * where the seed must not be loaded.
 */
export const testLoginsAllowed = (env: NodeJS.ProcessEnv = process.env) =>
  identityMode(env) && (env.NODE_ENV !== "production" || env.IDENTITY_TEST_LOGINS === "true");
