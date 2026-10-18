import { DonorsScreen } from "@/features/donors/screen";

export default async function DonorsPage() {
  return DonorsScreen({
    heading: {
      title: "Donors",
      section: "Records",
      description: "The funding partners behind CREAW's projects",
    },
  });
}
