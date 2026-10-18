import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { MediationRegister } from "@/features/vawg/components/mediation-register";
import { OpenMediationButton } from "@/features/vawg/components/mediation-dialogs";
import { vawgSection } from "../vawg-workspace";

export default async function VawgMediationPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const { view, workspace, heading, can } = await vawgSection(params, "mediation");
  if (!workspace) return view;
  return (
    <div className="flex flex-col gap-[22px]">
      <PageHeading {...heading} />
      {workspace.mediations ? (
        <MediationRegister
          workspace={workspace}
          can={{
            edit: can("MEDIATION_EDIT"),
            openCase: can("CASE_EDIT"),
            attach: can("DOCUMENT_UPLOAD"),
            download: can("DOCUMENT_DOWNLOAD"),
          }}
          toolbar={can("MEDIATION_EDIT") && <OpenMediationButton key="open-mediation" />}
        />
      ) : (
        <AlertBanner tone="warning">
          The mediation register could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </div>
  );
}
