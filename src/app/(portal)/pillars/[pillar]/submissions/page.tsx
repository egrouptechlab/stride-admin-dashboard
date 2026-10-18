import { SubmissionsScreen } from "@/features/submissions/screen";
import { pillarContext, sectionGate } from "../context";

export default async function PillarSubmissionsPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const context = await pillarContext(params);
  const { pillarId, look } = context;
  const title = "Field submissions";
  const gate = sectionGate(context, "FIELD_SUBMISSION_VIEW", title, "field submissions");
  if (gate) return gate;
  return SubmissionsScreen({
    heading: {
      title,
      section: look.name,
      description: `${look.name} data captured on the MERL mobile app, waiting for verification`,
    },
    pillarId,
  });
}
