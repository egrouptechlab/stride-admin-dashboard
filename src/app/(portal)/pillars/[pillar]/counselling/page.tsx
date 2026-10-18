import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { CounsellingRegister } from "@/features/vawg/components/counselling-register";
import { LogCounsellingButton } from "@/features/vawg/components/counselling-dialogs";
import { vawgSection } from "../vawg-workspace";

export default async function VawgCounsellingPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const { view, workspace, heading, session, can } = await vawgSection(params, "counselling");
  if (!workspace) return view;
  return (
    <div className="flex flex-col gap-[22px]">
      <PageHeading {...heading} />
      {workspace.counselling ? (
        <CounsellingRegister
          workspace={workspace}
          can={{ log: can("COUNSELLING_LOG") }}
          toolbar={
            can("COUNSELLING_LOG") && (
              <LogCounsellingButton key="log-counselling" currentUserId={session.user.id} />
            )
          }
        />
      ) : (
        <AlertBanner tone="warning">
          The counselling register could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </div>
  );
}
