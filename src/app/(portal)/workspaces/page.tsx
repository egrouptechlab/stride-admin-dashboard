import { requireSession } from "@/lib/auth/session-server";
import { WorkspacePicker } from "@/components/portal/workspace-picker";

export default async function WorkspacePickerPage() {
  const session = await requireSession();
  return <WorkspacePicker firstName={session.user.firstName} grants={session.grants} />;
}
