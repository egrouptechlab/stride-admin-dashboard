import { AssessmentsScreen } from "@/features/assessments/screen";

export default async function AssessmentsPage() {
  return AssessmentsScreen({
    heading: {
      title: "Organisation assessments",
      section: "Records",
      description: "WRO partner capacity scoring and due diligence",
    },
  });
}
