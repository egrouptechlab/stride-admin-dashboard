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
            edit: can("RECORD_UPDATE"),
            openCase: can("RECORD_UPDATE"),
            attach: can("RECORD_WRITE"),
            download: can("RECORD_READ"),
          }}
          toolbar={can("RECORD_UPDATE") && <OpenMediationButton key="open-mediation" />}
        />
      ) : (
        <AlertBanner tone="warning">
          The mediation register could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </div>
  );
}
