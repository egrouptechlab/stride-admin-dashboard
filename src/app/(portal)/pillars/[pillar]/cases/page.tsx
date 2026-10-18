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
          edit: can("CASE_EDIT"),
          attach: can("DOCUMENT_UPLOAD"),
          download: can("DOCUMENT_DOWNLOAD"),
          export: can("REPORT_EXPORT_CSV"),
          counsel: can("COUNSELLING_LOG"),
          close: can("CASE_CLOSE"),
        }}
        toolbar={
          <VawgHeadingActions
            key="case-actions"
            currentUserId={session.user.id}
            canExport={false}
            canOpenCase={can("CASE_EDIT")}
            canOpenMediation={can("MEDIATION_EDIT")}
          />
        }
      />
    </div>
  );
}
