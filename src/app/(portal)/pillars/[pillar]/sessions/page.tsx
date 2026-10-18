import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { parsePeriod } from "@/features/sessions/model";
import { SessionWorkspaceView } from "@/features/sessions/components/session-register";
import { LogSessionButton } from "@/features/sessions/components/session-dialogs";
import { loadSessionsWorkspace } from "../loaders";
import { loadPillar, NoPillarAccess, NoSectionAccess, pillarContext } from "../context";

export default async function PillarSessionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ pillar: string }>;
  searchParams?: Promise<{ period?: string }>;
}) {
  const { session, code, look, can, canEnter } = await pillarContext(params, ["srhr", "skilling"]);
  const heading = {
    title: "Sessions",
    section: look.name,
    description: "Group sessions held, who attended and the curriculum they covered",
  };
  if (!canEnter) return <NoPillarAccess title={heading.title} section={look.name} />;
  if (!can("ACTIVITY_SESSION_VIEW"))
    return <NoSectionAccess title={heading.title} section={look.name} what="group sessions" />;
  const period = parsePeriod((await searchParams)?.period);
  const pillar = await loadPillar(code, period);
  if (!pillar) return <NoPillarAccess title={heading.title} section={look.name} />;
  const workspace = await loadSessionsWorkspace(
    session.grants,
    code,
    period,
    { id: session.user.id, name: session.user.name },
    pillar.cards.sessions
  );
  return (
    <div className="flex flex-col gap-[22px]">
      <PageHeading {...heading} />
      {workspace && workspace !== "failed" ? (
        <SessionWorkspaceView
          workspace={workspace}
          can={{
            log: can("ACTIVITY_SESSION_LOG"),
            attach: can("DOCUMENT_UPLOAD"),
            download: can("DOCUMENT_DOWNLOAD"),
            export: can("REPORT_EXPORT_CSV"),
          }}
          toolbar={
            can("ACTIVITY_SESSION_LOG") && (
              <LogSessionButton
                key="log-session"
                pillar={workspace.pillar}
                currentUser={workspace.currentUser}
              />
            )
          }
        />
      ) : (
        <AlertBanner tone="warning">
          The session register could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </div>
  );
}
