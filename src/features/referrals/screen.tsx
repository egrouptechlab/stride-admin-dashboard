import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session-server";
import { hasModulePermission, hasPermission } from "@/lib/auth/permissions";
import type { PageHeadingText } from "@/components/portal/page-heading";
import { referralsApi } from "@/features/referrals/api";
import { ReferralsContent } from "@/features/referrals/components";

/** The referral queue, across pillars or, with `pillarId`, the referrals touching one pillar. */
export async function ReferralsScreen({
  heading,
  pillarId,
}: {
  heading: PageHeadingText;
  pillarId?: number;
}) {
  const session = await requireSession();
  if (
    pillarId === undefined
      ? !hasModulePermission(session.grants, "PARTICIPANT_READ")
      : !hasPermission(session.grants, "PARTICIPANT_READ", { pillarId })
  )
    notFound();
  const [initial, pillars, destinations] = await Promise.all([
    referralsApi.list({ page: 1, pageSize: 25, pillarId }, session.grants),
    referralsApi.pillars(),
    hasModulePermission(session.grants, "PARTICIPANT_WRITE")
      ? referralsApi.destinations()
      : Promise.resolve({ internalPillarIds: [], partnerInstitutions: [] }),
  ]);
  return (
    <ReferralsContent
      heading={heading}
      initial={initial}
      pillars={pillars}
      pillarId={pillarId}
      catalog={destinations}
      grants={session.grants}
    />
  );
}
