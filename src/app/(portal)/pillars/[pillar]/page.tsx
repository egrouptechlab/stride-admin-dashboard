import { hasPermission, type EffectiveGrant } from "@/lib/auth/permissions";
import type { PillarView } from "@/features/pillars/api";
import { PillarOverview } from "@/features/pillars/components";
import { submissionsApi } from "@/features/submissions/api";
import type { VawgSummary } from "@/features/vawg/model";
import { VawgSummaryCards } from "@/features/vawg/components/summary-cards";
import { parsePeriod } from "@/features/sessions/model";
import { CurriculumProgressCard } from "@/features/participants/curriculum-card";
import { SessionSummaryCards } from "@/features/sessions/components/summary-cards";
import { TrainingSummaryCards } from "@/features/training/components/summary-cards";
import { summaryFromCards } from "@/features/training/model";
import { loadPillar, NoPillarAccess, pillarContext } from "./context";

/** This pillar's newest field submissions, or none when the user can't view them here. */
async function loadSubmissions(grants: readonly EffectiveGrant[], pillarId: number) {
  if (!hasPermission(grants, "FIELD_SUBMISSION_VIEW", { pillarId })) return [];
  return submissionsApi
    .list({ pillarId, page: 1, pageSize: 3 })
    .then((list) => list.items)
    .catch(() => []);
}

/** The VAWG cards as the summary component shows them. */
function vawgSummary(cards: NonNullable<PillarView["cards"]["vawg"]>): VawgSummary {
  return {
    survivors: cards.survivors,
    openCases: cards.open_cases,
    sessions: cards.counselling_sessions ?? 0,
    sessionsThisQuarter: cards.counselling_this_quarter ?? 0,
    concluded: cards.concluded,
    openMediations: cards.open_mediations,
    mediationsResolvedThisQuarter: cards.mediations_resolved_this_quarter,
  };
}

/** The pillar's own headline cards where its role opens that work, else the generic counts. */
function pillarKpis(pillar: PillarView, can: (code: string) => boolean) {
  const look = { color: pillar.color, tint: pillar.tint };
  const { vawg, trainees, sessions, curriculum } = pillar.cards;
  if (pillar.code === "vawg" && vawg && can("CASE_VIEW") && can("PARTICIPANT_VIEW"))
    return <VawgSummaryCards summary={vawgSummary(vawg)} {...look} />;
  if (pillar.code === "skilling" && trainees && can("TRAINING_ENROLLMENT_VIEW"))
    return <TrainingSummaryCards summary={summaryFromCards(trainees)} {...look} />;
  if (sessions && can("ACTIVITY_SESSION_VIEW"))
    return (
      <>
        <SessionSummaryCards summary={sessions.summary} {...look} />
        {curriculum && <CurriculumProgressCard card={curriculum} {...look} />}
      </>
    );
  return undefined;
}

export default async function PillarDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ pillar: string }>;
  searchParams?: Promise<{ period?: string }>;
}) {
  const { session, code, look, can, canEnter } = await pillarContext(params);
  if (!canEnter) return <NoPillarAccess title={look.fullName} section={look.name} />;
  const period = parsePeriod((await searchParams)?.period);
  const pillar = await loadPillar(code, period);
  if (!pillar) return <NoPillarAccess title={look.fullName} section={look.name} />;
  const submissions = await loadSubmissions(session.grants, pillar.id);
  return (
    <PillarOverview
      heading={{
        title: pillar.fullName,
        section: pillar.name,
        description: `${pillar.name} dashboard · lead ${pillar.leadName ?? "not assigned"}`,
      }}
      pillar={pillar}
      kpis={pillarKpis(pillar, can)}
      canViewSubmissions={can("FIELD_SUBMISSION_VIEW")}
      submissionsHref={`/pillars/${code}/submissions`}
      submissions={submissions}
    />
  );
}
