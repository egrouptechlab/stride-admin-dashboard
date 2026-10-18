import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { loadWroRegister } from "../loaders";
import { loadPillar, NoPillarAccess, pillarContext } from "../context";

export default async function WroOrganisationsPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const { session, code, pillarId, look, canEnter } = await pillarContext(params, ["wros"]);
  const heading = {
    title: "Organisations",
    section: look.name,
    description: "Partner organisations, their profile and where they are in the pipeline",
  };
  if (!canEnter) return <NoPillarAccess title={heading.title} section={look.name} />;
  const pillar = await loadPillar(code, "quarter");
  if (!pillar) return <NoPillarAccess title={heading.title} section={look.name} />;
  const register = await loadWroRegister(session.grants, pillarId, pillar.pipelineStages);
  return (
    <div className="flex flex-col gap-[22px]">
      <PageHeading {...heading} />
      {register ?? (
        <AlertBanner tone="warning">
          The organisation register could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </div>
  );
}
