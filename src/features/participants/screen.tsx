import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session-server";
import { hasModulePermission, hasPermission } from "@/lib/auth/permissions";
import type { PageHeadingText } from "@/components/portal/page-heading";
import { participantsApi } from "@/features/participants/api";
import { ParticipantsContent } from "@/features/participants/components";

/** The participant registry, across pillars or, with `pillarId`, one pillar's participants. */
export async function ParticipantsScreen({
  heading,
  pillarId,
}: {
  heading: PageHeadingText;
  pillarId?: number;
}) {
  const session = await requireSession();
  if (
    pillarId === undefined
      ? !hasModulePermission(session.grants, "PARTICIPANT_VIEW")
      : !hasPermission(session.grants, "PARTICIPANT_VIEW", { pillarId })
  )
    notFound();
  const [initial, catalog] = await Promise.all([
    participantsApi.list({ page: 1, pageSize: 25, pillarId }),
    participantsApi.catalog(),
  ]);
  return (
    <ParticipantsContent
      heading={heading}
      initial={initial}
      catalog={catalog}
      grants={session.grants}
      pillarId={pillarId}
    />
  );
}
