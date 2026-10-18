import { ReferralsScreen } from "@/features/referrals/screen";

export default async function ReferralsPage() {
  return ReferralsScreen({
    heading: {
      title: "Referral queue",
      section: "Records",
      description:
        "Participants moving between pillars — accepting adds an enrollment to the same record",
    },
  });
}
