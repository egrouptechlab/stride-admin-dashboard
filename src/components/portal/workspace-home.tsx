import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { EffectiveGrant } from "@/lib/auth/grants";
import { StatusBadge } from "@/components/ui/status-badge";
import { PageHeading } from "./page-heading";
import { featuresFor, type Workspace } from "./workspaces";

/**
 * A workspace's home: what the team can do here, as the spec's features the user's roles allow.
 * Built features link to their page; the rest are marked as coming, so nobody hunts for a page
 * that doesn't exist yet.
 */
export function WorkspaceHome({
  workspace,
  grants,
  lead,
}: {
  workspace: Workspace;
  grants: readonly EffectiveGrant[];
  /** Shown between the workspace's intro and its features, e.g. the collections dashboard. */
  lead?: ReactNode;
}) {
  const features = featuresFor(workspace.id, grants);
  return (
    <>
      <PageHeading
        title={workspace.name}
        section="Workspaces"
        description={workspace.description}
      />
      <section
        aria-labelledby="workspace-intro"
        className="card-shade mb-6 flex items-start gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: `4px solid ${workspace.accent}`,
          backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${workspace.accent} 14%, white), white 70%)`,
        }}
      >
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white"
          style={{ color: workspace.accent }}
        >
          <workspace.icon size={24} />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id="workspace-intro" className="font-heading text-xl font-bold text-psp-ink">
            {workspace.name}
          </h2>
          <p className="max-w-[720px] text-[14.5px] text-psp-body">{workspace.description}</p>
        </div>
      </section>
      {lead}
      <h2 className="mb-3 text-[12px] font-semibold uppercase tracking-[.12em] text-psp-faint">
        What you can do here
      </h2>
      {features.length ? (
        <ul className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {features.map((feature) => {
            const body = (
              <>
                <span className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-psp-neutral-soft px-2 py-0.5 font-mono text-[11.5px] font-semibold text-psp-body">
                    {feature.id}
                  </span>
                  {feature.href ? (
                    <ArrowRight aria-hidden="true" size={16} className="text-psp-faint" />
                  ) : (
                    <StatusBadge tone="neutral">Coming soon</StatusBadge>
                  )}
                </span>
                <span className="font-heading text-[16px] font-bold text-psp-ink">
                  {feature.name}
                </span>
                <span className="text-[13.5px] leading-snug text-psp-body">{feature.summary}</span>
              </>
            );
            const frame =
              "flex h-full flex-col gap-2 rounded-[14px] border border-psp-line bg-white p-4";
            return (
              <li key={feature.id}>
                {feature.href ? (
                  <Link
                    href={feature.href}
                    className={`${frame} hover:border-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary`}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className={frame}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-[14px] border border-dashed border-psp-line-strong bg-white p-5 text-sm text-psp-body">
          Your roles open this workspace but none of its features yet. Ask a PSP administrator if
          you need more.
        </p>
      )}
    </>
  );
}
