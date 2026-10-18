import { ProjectsScreen } from "@/features/projects/screen";
import { NoPillarAccess, pillarContext } from "../context";

export default async function PillarProjectsPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const { pillarId, look, canEnter } = await pillarContext(params);
  if (!canEnter) return <NoPillarAccess title="Projects" section={look.name} />;
  return ProjectsScreen({
    heading: {
      title: "Projects",
      section: look.name,
      description: `${look.name}'s funded initiatives and the grants attached to them`,
    },
    pillarId,
  });
}
