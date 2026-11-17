import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createPortalApiClient } from "@/lib/api/portal-client";
import { hasPermission } from "./grants";
import {
  SESSION_COOKIE_NAME,
  toPortalSessionUser,
  type Session,
  type SessionUser,
} from "./session";

export type { SessionUser, Session };

const meSchema = z.object({
  resultCode: z.number(),
  success: z.boolean(),
  message: z.string(),
  data: z.union([
    z.object({
      user: z.object({
        id: z.number(),
        first_name: z.string(),
        last_name: z.string(),
        email: z.string().nullable(),
        middle_name: z.string().nullable().optional(),
        username: z.string().optional(),
        // Masked by the API; the profile shows it as it arrives.
        phone_number: z.string().nullable().optional(),
        status: z.string().optional(),
        password_change_required: z.boolean().optional(),
      }),
      grants: z.array(z.object({ permissionCode: z.string() })),
      roles: z.array(z.string()).default([]),
    }),
    z.null(),
  ]),
});

/**
 * The signed-in user and their effective grants, resolved through /auth/me.
 * Returns null for a missing, expired or rejected token. Wrapped in React
 * cache() so the layout and page of one request share a single lookup.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const response = await createPortalApiClient().request(
      {
        method: "GET",
        path: "/auth/me",
        routeTemplate: "/auth/me",
        token,
      },
      meSchema
    );
    if (!response.success || !response.data) return null;
    const { user, grants, roles } = response.data;
    return { user: toPortalSessionUser(user, roles), grants };
  } catch {
    return null;
  }
});

/**
 * The session, or a redirect to /login. Use in pages, layouts and Server Actions. A user whose
 * account requires a new password is sent to set one first, so no page opens and no write runs
 * until they do (spec X-01; contract → Open questions 1).
 */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.passwordChangeRequired) redirect("/login?change=required");
  return session;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  return (await getSession())?.user ?? null;
}

/**
 * Whether the signed-in user holds any of `codes`: the check a Server Action makes before it
 * calls the API (spec X-02, rule 14). `requireSession` is cached, so this adds no lookup.
 */
export async function sessionCan(...codes: string[]): Promise<boolean> {
  const { grants } = await requireSession();
  return codes.some((code) => hasPermission(grants, code));
}
