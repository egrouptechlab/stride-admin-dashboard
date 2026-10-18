import { notFound, redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session-server";
import { navigationFor } from "@/components/portal/navigation";

/** Administration has no page of its own: it opens the first admin page the user may use. */
export default async function AdministrationPage() {
  const session = await requireSession();
  const first = navigationFor({ kind: "admin" }, session.grants)[0]?.items[0];
  if (!first) notFound();
  redirect(first.href);
}
