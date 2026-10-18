import { AlertBanner } from "@/components/ui/alert-banner";
import { PageHeading } from "@/components/portal/page-heading";
import { loadVawgWorkspace } from "./loaders";
import { loadPillar, NoPillarAccess, NoSectionAccess, pillarContext } from "./context";

type Section = "cases" | "counselling" | "mediation";

const sections: Record<Section, { title: string; what: string; description: string }> = {
  cases: {
    title: "Legal cases",
    what: "legal cases",
    description: "Survivors' cases from intake to judgment, with court sessions",
  },
  counselling: {
    title: "Counselling",
    what: "counselling",
    description: "Psychosocial support sessions, with or without a legal case",
  },
  mediation: {
    title: "Mediation",
    what: "mediation",
    description: "Disputes settled outside court, and those that move on to a case",
  },
};

/**
 * Loads the VAWG case workspace for one of its pages. Returns the page to show in place of
 * the register (no access, or a load failure), or the workspace and the page's heading.
 */
export async function vawgSection(params: Promise<{ pillar: string }>, section: Section) {
  const context = await pillarContext(params, ["vawg"]);
  const { session, code, look, can, canEnter } = context;
  const text = sections[section];
  const heading = { title: text.title, section: look.name, description: text.description };
  const fail = (view: React.ReactNode) => ({ view, workspace: undefined, heading, ...context });
  if (!canEnter) return fail(<NoPillarAccess title={text.title} section={look.name} />);
  const sectionPermission = {
    cases: "CASE_VIEW",
    counselling: "COUNSELLING_VIEW",
    mediation: "MEDIATION_VIEW",
  }[section];
  if (!can(sectionPermission) || !can("CASE_VIEW") || !can("PARTICIPANT_VIEW"))
    return fail(<NoSectionAccess title={text.title} section={look.name} what={text.what} />);
  const pillar = await loadPillar(code, "quarter");
  if (!pillar) return fail(<NoPillarAccess title={text.title} section={look.name} />);
  const workspace = await loadVawgWorkspace(
    session.grants,
    code,
    session.user.id,
    pillar.cards.vawg
  );
  if (!workspace || workspace === "failed")
    return fail(
      <div className="flex flex-col gap-5">
        <PageHeading {...heading} />
        <AlertBanner tone="warning">
          The {text.what} register could not be loaded. Refresh the page to try again.
        </AlertBanner>
      </div>
    );
  return { view: undefined, workspace, heading, ...context };
}
