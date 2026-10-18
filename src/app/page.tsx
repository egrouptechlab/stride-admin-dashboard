import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session-server";
import { landingPath } from "@/components/portal/workspaces";

// Proxy only checks cookie presence; resolve the session so a stale cookie
// lands on login instead of bouncing through the portal layout.
export default async function Home() {
  const session = await getSession();
  redirect(session ? landingPath(session.grants) : "/login");
}
