import { GrantsScreen } from "@/features/grants/screen";

export default async function GrantsPage() {
  return GrantsScreen({
    heading: {
      title: "Grants",
      section: "Records",
      description: "WEE business grants and WRO sub-grants",
    },
  });
}
