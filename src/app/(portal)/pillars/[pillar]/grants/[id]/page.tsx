import { GrantDetailScreen } from "@/features/grants/detail-screen";
import { pillarContext, sectionGate } from "../../context";

export default async function PillarGrantDetailPage({
  params,
}: {
  params: Promise<{ pillar: string; id: string }>;
}) {
  const context = await pillarContext(params, ["wee", "wros"]);
  const { code, pillarId, look } = context;
  const gate = sectionGate(context, "GRANT_APPLICATION_VIEW", "Grant application", "grants");
  if (gate) return gate;
  return GrantDetailScreen({
    id: (await params).id,
    pillarId,
    backHref: `/pillars/${code}/grants`,
    section: look.name,
  });
}
