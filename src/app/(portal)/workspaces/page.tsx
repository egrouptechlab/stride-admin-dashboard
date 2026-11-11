import { requireSession } from "@/lib/auth/session-server";
import { eatGreeting, formatEatLongDate } from "@/lib/time";
import { WorkspacePicker } from "@/components/portal/workspace-picker";

export default async function WorkspacePickerPage() {
  const session = await requireSession();
  const now = new Date();
  return (
    <WorkspacePicker
      firstName={session.user.firstName}
      roles={session.user.roles}
      grants={session.grants}
      greeting={eatGreeting(now)}
      today={formatEatLongDate(now)}
    />
  );
}
