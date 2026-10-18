import { DonorsScreen } from "@/features/donors/screen";
import { NoPillarAccess, pillarContext } from "../../context";

export default async function PillarDonorsPage({
  params,
}: {
  params: Promise<{ pillar: string }>;
}) {
  const { look, canEnter } = await pillarContext(params);
  if (!canEnter) return <NoPillarAccess title="Donors" section={look.name} />;
  return DonorsScreen({
    heading: {
      title: "Donors",
      section: look.name,
      // TODO(api): /donors has no pillar filter, so this lists donors across the caller's pillars.
      description: "The funding partners behind CREAW's projects",
    },
  });
}
