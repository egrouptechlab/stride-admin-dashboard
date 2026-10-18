import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { TraineeRegister } from "@/features/training/components/trainee-register";
import { EnrolTraineeButton } from "@/features/training/components/trainee-dialogs";
import { loadTrainingWorkspace } from "../loaders";
import { loadPillar, NoPillarAccess, NoSectionAccess, pillarContext } from "../context";

export default async function SkillingTraineesPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const { session, code, look, can, canEnter } = await pillarContext(params, ["skilling"]);
  const heading = {
    title: "Trainees",
    section: look.name,
    description: "Enrolments by course and centre, through to work and grant recommendations",
  };
  if (!canEnter) return <NoPillarAccess title={heading.title} section={look.name} />;
  if (!can("TRAINING_ENROLLMENT_VIEW"))
    return <NoSectionAccess title={heading.title} section={look.name} what="trainee records" />;
  const pillar = await loadPillar(code, "quarter");
  if (!pillar) return <NoPillarAccess title={heading.title} section={look.name} />;
  const workspace = await loadTrainingWorkspace(session.grants, code, pillar.cards.trainees);
  const canEdit = can("TRAINING_ENROLLMENT_EDIT");
  return (
    <div className="flex flex-col gap-[22px]">
      <PageHeading {...heading} />
      {workspace && workspace !== "failed" ? (
        <TraineeRegister
          workspace={workspace}
          can={{
            edit: canEdit,
            recommend: canEdit && can("REFERRAL_CREATE"),
            export: can("REPORT_EXPORT_CSV"),
          }}
          toolbar={canEdit ? <EnrolTraineeButton key="enrol-trainee" /> : null}
        />
      ) : (
        <AlertBanner tone="warning">
          The trainee register could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </div>
  );
}
