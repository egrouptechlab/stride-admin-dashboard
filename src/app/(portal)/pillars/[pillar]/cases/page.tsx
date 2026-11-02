import { PageHeading } from "@/components/portal/page-heading";
import { CaseRegister } from "@/features/vawg/components/case-register";
import { VawgHeadingActions } from "@/features/vawg/components/heading-actions";
import { vawgSection } from "../vawg-workspace";

export default async function VawgCasesPage({ params }: { params: Promise<{ pillar: string }> }) {
  const { view, workspace, heading, session, can } = await vawgSection(params, "cases");
  if (!workspace) return view;
  return (
    <div className="flex flex-col gap-[22px]">
      <PageHeading {...heading} />
      <CaseRegister
        workspace={workspace}
        can={{
          edit: can("RECORD_UPDATE"),
          attach: can("RECORD_WRITE"),
          download: can("RECORD_READ"),
          export: can("REPORT_READ"),
          counsel: can("RECORD_WRITE"),
          close: can("RECORD_WRITE"),
        }}
        toolbar={
          <VawgHeadingActions
            key="case-actions"
            currentUserId={session.user.id}
            canExport={false}
            canOpenCase={can("RECORD_UPDATE")}
            canOpenMediation={can("RECORD_UPDATE")}
          />
        }
      />
    </div>
  );
}
