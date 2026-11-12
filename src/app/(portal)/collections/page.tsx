import { WorkspacePage } from "@/components/portal/workspace-page";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { collectionsApi } from "@/features/collections/api";
import { CollectionsDashboardView } from "@/features/collections/components/dashboard";

/** The Collections home: the dashboard (COL-08) first, opening on today in EAT, then the features. */
export default async function CollectionsPage() {
  const session = await requireSession();
  const today = eatToday();
  const dashboard = hasPermission(session.grants, PERMISSIONS.collectionView)
    ? await collectionsApi.dashboard(today, today).catch(() => null)
    : undefined;
  return (
    <WorkspacePage
      id="collections"
      lead={
        dashboard !== undefined && (
          <CollectionsDashboardView
            initial={dashboard}
            initialPeriod={{ fromDay: today, toDay: today }}
            today={today}
          />
        )
      }
    />
  );
}
