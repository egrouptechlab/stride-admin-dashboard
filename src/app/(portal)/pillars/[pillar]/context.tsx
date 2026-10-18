import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isPillarShown, pillarLookBySlug } from "@/components/portal/pillars";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { pillarsApi, PillarApiError } from "@/features/pillars/api";
import { pillarCodeSchema, type PillarCode } from "@/features/pillars/schemas";
import { ids } from "./loaders";

/**
 * The pillar a workspace page belongs to, from its URL: the signed-in session, the pillar's
 * id and look, and a permission check scoped to it. An unknown or hidden pillar, or one this
 * page has no section for (`only`), is a not-found page.
 */
export async function pillarContext(
  params: Promise<{ pillar: string }>,
  only?: readonly PillarCode[]
) {
  const session = await requireSession();
  const parsed = pillarCodeSchema.safeParse((await params).pillar);
  if (!parsed.success || !isPillarShown(parsed.data)) notFound();
  const code = parsed.data;
  if (only && !only.includes(code)) notFound();
  const pillarId = ids[code];
  const look = pillarLookBySlug(code)!;
  const can = (permission: string) => hasPermission(session.grants, permission, { pillarId });
  return { session, code, pillarId, look, can, canEnter: can("DASHBOARD_VIEW") };
}

/**
 * The pillar's summary, shared by the pages of one request; null when the API refuses
 * access (a 404 becomes a not-found page).
 */
export const loadPillar = cache((code: PillarCode, period: string) =>
  pillarsApi.get(code, { period }).catch((error) => {
    if (error instanceof PillarApiError && error.status === 404) notFound();
    if (error instanceof PillarApiError && error.status === 403) return null;
    throw error;
  })
);

/** Shown in place of a pillar page the user's roles don't open. */
export function NoPillarAccess({ title, section }: { title?: string; section: string }) {
  return (
    <div className="flex flex-col gap-5">
      {title && <PageHeading title={title} section={section} />}
      <AlertBanner tone="warning">
        You do not have access to this pillar.{" "}
        <Link href="/pillars" className="font-semibold underline">
          Choose another workspace
        </Link>
      </AlertBanner>
    </div>
  );
}

/** Shown when the user may open the pillar but their role doesn't include this page's work. */
export function NoSectionAccess({
  title,
  section,
  what,
}: {
  title: string;
  section: string;
  what: string;
}) {
  return (
    <div className="flex flex-col gap-5">
      <PageHeading title={title} section={section} />
      <AlertBanner tone="info">
        Your role doesn&apos;t include {what} in {section}. Ask a system administrator if you need
        it.
      </AlertBanner>
    </div>
  );
}

/**
 * For a page that doesn't need the pillar's summary: shown in place of the page when the
 * user lacks its permission here. Someone in the pillar is told what their role lacks;
 * someone outside it, that they have no access.
 */
export function sectionGate(
  context: { look: { name: string }; can: (code: string) => boolean; canEnter: boolean },
  permission: string,
  title: string,
  what: string
) {
  if (context.can(permission)) return null;
  return context.canEnter ? (
    <NoSectionAccess title={title} section={context.look.name} what={what} />
  ) : (
    <NoPillarAccess title={title} section={context.look.name} />
  );
}
