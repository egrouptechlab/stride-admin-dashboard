import { GrantDetailScreen } from "@/features/grants/detail-screen";

export default async function GrantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return GrantDetailScreen({ id: (await params).id });
}
