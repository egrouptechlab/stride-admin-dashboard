import { AssessmentsScreen } from "@/features/assessments/screen";
import { pillarContext, sectionGate } from "../context";

export default async function WroAssessmentsPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const context = await pillarContext(params, ["wros"]);
  const { look } = context;
  const title = "Assessments";
  const gate = sectionGate(context, "ORG_ASSESSMENT_VIEW", title, "organisation assessments");
  if (gate) return gate;
  return AssessmentsScreen({
    heading: {
      title,
      section: look.name,
      description: "Partner capacity scoring and due diligence",
    },
  });
}
