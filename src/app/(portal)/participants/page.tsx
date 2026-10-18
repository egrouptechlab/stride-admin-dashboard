import { ParticipantsScreen } from "@/features/participants/screen";

export default async function ParticipantsPage() {
  return ParticipantsScreen({
    heading: {
      title: "Participants",
      section: "Records",
      description: "One registry across all pillars — a participant can hold several enrollments",
    },
  });
}
