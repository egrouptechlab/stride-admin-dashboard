import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import type { EffectiveGrant } from "@/lib/auth/grants";
import { WORKSPACES, openWorkspaces } from "./workspaces";

/**
 * Where a user with more than one workspace (or none) lands: one card per team workspace. Cards
 * the user can't open stay visible but locked, so a new joiner sees what exists and whom to ask.
 */
export function WorkspacePicker({
  firstName,
  grants,
}: {
  firstName: string;
  grants: readonly EffectiveGrant[];
}) {
  const open = new Set(openWorkspaces(grants).map((workspace) => workspace.id));
  return (
    <div className="mx-auto flex max-w-[1080px] flex-col gap-8 py-6 md:py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="rounded-full border border-psp-line bg-white px-3 py-1 text-[12.5px] font-semibold text-psp-body">
          Welcome back, {firstName}
        </p>
        <h1 className="font-heading text-[clamp(26px,4vw,36px)] font-bold text-psp-ink">
          Choose a <span className="text-primary">workspace</span>
        </h1>
        <p className="max-w-[520px] text-[15px] text-psp-body">
          {open.size
            ? "Each team has its own workspace and menu. Switch at any time from the sidebar."
            : "Your account has no workspace yet. Ask a PSP administrator to assign you a role."}
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {WORKSPACES.map((workspace) => {
          const enabled = open.has(workspace.id);
          const body = (
            <>
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-xl"
                style={{ color: workspace.accent, backgroundColor: "var(--psp-surface)" }}
              >
                <workspace.icon size={22} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-heading text-[17px] font-bold text-psp-ink">
                  {workspace.name}
                </span>
                <span className="text-[12.5px] font-semibold text-psp-muted">{workspace.team}</span>
                <span className="text-[13.5px] leading-snug text-psp-body">
                  {workspace.description}
                </span>
              </span>
              {enabled ? (
                <ArrowRight aria-hidden="true" size={18} className="shrink-0 text-psp-faint" />
              ) : (
                <Lock aria-hidden="true" size={16} className="shrink-0 text-psp-faint" />
              )}
            </>
          );
          const frame =
            "flex h-full items-start gap-3.5 rounded-[14px] border bg-white p-[18px] text-left";
          return (
            <li key={workspace.id}>
              {enabled ? (
                <Link
                  href={workspace.href}
                  className={`${frame} border-psp-line transition-shadow hover:border-psp-brand-line hover:shadow-[0_8px_24px_-12px_rgba(20,26,58,.25)] focus-visible:outline-2 focus-visible:outline-primary`}
                  style={{ borderTop: `4px solid ${workspace.accent}` }}
                >
                  {body}
                </Link>
              ) : (
                <div
                  aria-disabled="true"
                  className={`${frame} border-psp-line opacity-60`}
                  title="Your roles don't open this workspace"
                >
                  {body}
                  <span className="sr-only">
                    (locked: your roles don&apos;t open this workspace)
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
