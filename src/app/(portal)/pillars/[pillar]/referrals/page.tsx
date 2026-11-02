import { ReferralsScreen } from "@/features/referrals/screen";
import { pillarContext, sectionGate } from "../context";

export default async function PillarReferralsPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const context = await pillarContext(params);
  const { pillarId, look } = context;
  const title = "Referrals";
  const gate = sectionGate(context, "PARTICIPANT_READ", title, "referrals");
  if (gate) return gate;
  return ReferralsScreen({
    heading: {
      title,
      section: look.name,
      description: `Participants referred into or out of ${look.name}`,
    },
    pillarId,
  });
}
