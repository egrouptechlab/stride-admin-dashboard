import { requireSession } from "@/lib/auth/session-server";
import {
  canOpenAdministration,
  canOpenOverview,
  pillarWorkspaces,
} from "@/components/portal/workspaces";
import { WorkspacePicker } from "@/features/workspaces/components";

export default async function WorkspacePickerPage() {
  const session = await requireSession();
  return (
    <WorkspacePicker
      firstName={session.user.firstName}
      pillars={pillarWorkspaces(session.grants)}
      canOpenOverview={canOpenOverview(session.grants)}
      canOpenAdministration={canOpenAdministration(session.grants)}
    />
  );
}
