import { PageHeading } from "@/components/portal/page-heading";
import { PillarRecordsTable } from "@/features/pillars/records-table";
import { PillarCreateButton } from "@/features/pillars/record-controls";
import { loadPillar, NoPillarAccess, pillarContext } from "../../context";

/** The pillar's enrolment records (for WROs, its organisations), with add and edit. */
export default async function PillarEnrolmentsPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const { code, look, can, canEnter } = await pillarContext(params);
  const title = code === "wros" ? "Enrolments" : "Enrolment records";
  if (!canEnter) return <NoPillarAccess title={title} section={look.name} />;
  const pillar = await loadPillar(code, "quarter");
  if (!pillar) return <NoPillarAccess title={title} section={look.name} />;
  const canEdit = can("PARTICIPANT_UPDATE");
  // WRO organisations are registered from their own register, with their profile.
  const canCreate = canEdit && pillar.hasPipeline && code !== "wros";
  return (
    <div className="flex flex-col gap-[22px]">
      <PageHeading
        title={title}
        section={look.name}
        description={`Each enrolment in ${pillar.name}, with its programme area and status`}
      />
      <PillarRecordsTable
        code={pillar.code}
        initial={{
          items: pillar.records,
          page: 1,
          pageSize: 25,
          totalItems: pillar.recordCount,
          totalPages: Math.max(1, Math.ceil(pillar.recordCount / 25)),
        }}
        label={`${pillar.name} programme records`}
        headerActions={
          canCreate ? <PillarCreateButton code={pillar.code} name={pillar.name} /> : undefined
        }
        canEdit={canEdit}
      />
    </div>
  );
}
