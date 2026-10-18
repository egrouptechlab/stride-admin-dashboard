import { GrantsScreen } from "@/features/grants/screen";
import { pillarContext, sectionGate } from "../context";

export default async function PillarGrantsPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const context = await pillarContext(params, ["wee", "wros"]);
  const { code, pillarId, look } = context;
  const title = code === "wros" ? "Sub-grants" : "Grant applications";
  const gate = sectionGate(context, "GRANT_APPLICATION_VIEW", title, "grant applications");
  if (gate) return gate;
  return GrantsScreen({
    heading: {
      title,
      section: look.name,
      description:
        code === "wros"
          ? "Sub-grants to partner organisations, through their sign-off chain"
          : "Business grants for women entrepreneurs, through their sign-off chain",
    },
    pillarId,
    detailPath: `/pillars/${code}/grants`,
  });
}
