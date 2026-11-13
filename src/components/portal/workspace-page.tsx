import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { hasAnyPermission } from "@/lib/auth/grants";
import { requireSession } from "@/lib/auth/session-server";
import { WorkspaceHome } from "./workspace-home";
import { openingPermissions, workspaceById, type WorkspaceId } from "./workspaces";

/** A workspace's home page; "Page not found" for a user whose roles don't open it (X-02). */
export async function WorkspacePage({ id, lead }: { id: WorkspaceId; lead?: ReactNode }) {
  const session = await requireSession();
  const workspace = workspaceById(id)!;
  if (!hasAnyPermission(session.grants, openingPermissions(workspace))) notFound();
  return <WorkspaceHome workspace={workspace} grants={session.grants} lead={lead} />;
}
