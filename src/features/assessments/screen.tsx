import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session-server";
import { hasModulePermission, hasPermission } from "@/lib/auth/permissions";
import type { PageHeadingText } from "@/components/portal/page-heading";
import { assessmentsApi } from "@/features/assessments/api";
import { AssessmentsContent } from "@/features/assessments/components";

/** WRO partner assessments; they belong to the WROs pillar wherever they are shown. */
const WRO_PILLAR_ID = 5;

export async function AssessmentsScreen({ heading }: { heading: PageHeadingText }) {
  const session = await requireSession();
  if (!hasModulePermission(session.grants, "RECORD_READ")) notFound();
  const can = (code: string) => hasPermission(session.grants, code, { pillarId: WRO_PILLAR_ID });
  const canCreate = can("RECORD_UPDATE");
  const [initial, createOptions] = await Promise.all([
    assessmentsApi.list(1, 25),
    canCreate ? assessmentsApi.options() : undefined,
  ]);
  return (
    <AssessmentsContent
      heading={heading}
      initial={initial}
      createOptions={createOptions}
      canRecommend={canCreate}
      canApprove={can("RECORD_UPDATE")}
      canAttach={can("RECORD_UPDATE") && can("RECORD_WRITE")}
      canDownload={can("RECORD_READ")}
    />
  );
}
