/**
 * The pillar workspace segment. It adds no UI (the portal shell draws the pillar's menu),
 * but gives Server Actions one segment to revalidate every pillar page under:
 * `revalidatePath("/pillars/[pillar]", "layout")`.
 */
export default function PillarWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return children;
}
