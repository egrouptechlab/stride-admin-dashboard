import { ProjectsScreen } from "@/features/projects/screen";

export default async function ProjectsPage() {
  return ProjectsScreen({
    heading: {
      title: "Projects",
      section: "Records",
      description: "Funded initiatives and the grants attached to them",
    },
  });
}
