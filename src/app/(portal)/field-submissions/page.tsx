import { SubmissionsScreen } from "@/features/submissions/screen";

export default async function FieldSubmissionsPage() {
  return SubmissionsScreen({
    heading: {
      title: "Field submissions",
      section: "Overview",
      description: "Data captured on the MERL mobile app, waiting for verification",
    },
  });
}
