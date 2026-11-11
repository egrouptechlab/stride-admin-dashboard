// Pure permission checks over a session's effective grants. Safe to import from client
// components; resolving grants from roles lives in permissions.ts.

/** One permission the user holds. PSP grants are global: there is no scoping. */
export interface EffectiveGrant {
  permissionCode: string;
}

/** True when the grants include `code`. */
export function hasPermission(grants: readonly EffectiveGrant[], code: string): boolean {
  return grants.some((grant) => grant.permissionCode === code);
}

/** True when the grants include at least one of `codes`, e.g. a page several teams may read. */
export function hasAnyPermission(
  grants: readonly EffectiveGrant[],
  codes: readonly string[]
): boolean {
  return codes.some((code) => hasPermission(grants, code));
}
