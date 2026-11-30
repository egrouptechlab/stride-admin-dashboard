import { notFound, redirect } from "next/navigation";
import { firstPageFor } from "@/components/portal/navigation";
import { requireSession } from "@/lib/auth/session-server";

/** Administration has no overview: its home opens the first of its pages the user may open. */
export default async function AdminPage() {
  const session = await requireSession();
  const first = firstPageFor("admin", session.grants);
  if (!first) notFound();
  redirect(first);
}
