import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { EffectiveGrant } from "@/lib/auth/grants";
import { cn } from "@/lib/utils";
import { PageHeading } from "./page-heading";
import { builtFeatures, type Workspace } from "./workspaces";

/**
 * A workspace's home: its pages the user's roles open, each with what it's for. Under a
 * dashboard they shrink to a compact list (the sidebar already names them); on their own they
 * are the page. Only pages that exist are listed.
 */
export function WorkspaceHome({
  workspace,
  grants,
  lead,
}: {
  workspace: Workspace;
  grants: readonly EffectiveGrant[];
  /** Shown above its pages, e.g. the collections dashboard. */
  lead?: ReactNode;
}) {
  const features = builtFeatures(workspace.id, grants);
  const compact = Boolean(lead);
  return (
    <>
      <PageHeading
        title={workspace.name}
        section="Workspaces"
        description={workspace.description}
      />
      {lead}
      <h2 className="mb-3 font-heading text-title font-bold text-psp-ink">
        {compact ? `More in ${workspace.name}` : `Pages in ${workspace.name}`}
      </h2>
      {features.length ? (
        <ul
          style={{ "--ws-accent": workspace.accent } as CSSProperties}
          className={cn(
            "grid",
            compact
              ? "overflow-hidden rounded-xl border border-psp-line workspace-shade md:grid-cols-2 xl:grid-cols-3"
              : "gap-3.5 md:grid-cols-2 xl:grid-cols-3"
          )}
        >
          {features.map((feature) => (
            <li key={feature.id} className={cn(compact && "border-b border-psp-divider")}>
              <Link
                href={feature.href!}
                className={cn(
                  "group flex h-full items-start gap-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                  compact
                    ? "px-5 py-3 hover:bg-white/60"
                    : "rounded-xl border border-psp-line workspace-shade p-4 transition hover:-translate-y-0.5 hover:border-psp-brand-line"
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-body font-semibold text-psp-ink group-hover:text-primary">
                    {feature.name}
                  </span>
                  <span className="text-note text-psp-body">{feature.summary}</span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  size={16}
                  className="mt-0.5 shrink-0 text-psp-faint group-hover:text-primary"
                />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-psp-line-strong surface-card p-5 text-body text-psp-body">
          Your roles open this workspace but none of its pages yet. Ask an Admin if you need more.
        </p>
      )}
    </>
  );
}
