import { ParticipantsScreen } from "@/features/participants/screen";
import { pillarContext, sectionGate } from "../context";

/** The people enrolled in the pillar: the participant registry, limited to this pillar. */
export default async function PillarBeneficiariesPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  // WROs enrol organisations, not people: their enrolments page is the whole list.
  const context = await pillarContext(params, ["vawg", "wee", "srhr", "skilling"]);
  const { pillarId, look } = context;
  const title = "Beneficiaries";
  const gate = sectionGate(context, "PARTICIPANT_READ", title, "participant records");
  if (gate) return gate;
  return ParticipantsScreen({
    heading: {
      title,
      section: look.name,
      description: `Everyone enrolled in ${look.name}, with their enrolments and progress`,
    },
    pillarId,
  });
}
