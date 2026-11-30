import { redirect } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { landingPath } from "@/components/portal/workspaces";
import { requireSession } from "@/lib/auth/session-server";

/**
 * The old workspace picker's address. The sidebar now lists every section, so this sends the user
 * to where they start; only someone whose roles open nothing stays, and is told why.
 */
export default async function WorkspacesPage() {
  const session = await requireSession();
  const landing = landingPath(session.grants);
  if (landing !== "/workspaces") redirect(landing);
  return (
    <>
      <PageHeading title="Nothing to open yet" section="Portal" />
      <p className="max-w-prose text-body text-psp-body">
        Your roles don&apos;t open any part of the portal yet. Ask an administrator to give you the
        role your team works in; it appears in the sidebar as soon as it&apos;s granted.
      </p>
    </>
  );
}
