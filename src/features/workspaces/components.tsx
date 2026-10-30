import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, LayoutDashboard, Lock, Settings2, type LucideIcon } from "lucide-react";
import type { PillarWorkspace } from "@/components/portal/workspaces";
import { cn } from "@/lib/utils";

/** What each pillar's workspace holds, in a line under its name. */
const pillarSummaries: Record<string, string> = {
  vawg: "Legal cases, counselling, mediation and court sessions",
  wee: "Business grants, beneficiaries and disbursements",
  srhr: "Outreach sessions, attendance and curriculum coverage",
  leadership: "Leadership programmes and participants",
  wros: "Partner organisations, assessments and sub-grants",
  skilling: "Trainee enrolments, training progress and grant recommendations",
};

/** Three to a row on wide screens; a short last row is centred rather than left with a gap. */
const tileClass =
  "group relative flex w-full items-center gap-4 overflow-hidden rounded-2xl px-5 py-5 text-left transition duration-200 sm:w-[calc(50%-12px)] xl:w-[calc((100%-48px)/3)]";

/** One pillar: a link into its workspace, or a locked card when the user's roles don't open it. */
function PillarTile({ workspace }: { workspace: PillarWorkspace }) {
  const { look, enabled, href } = workspace;
  const Icon = look.icon;
  const summary = pillarSummaries[look.slug] ?? "";
  if (!enabled)
    return (
      <div
        role="group"
        aria-disabled="true"
        aria-label={`${look.name}, no access`}
        className={cn(
          tileClass,
          "cursor-not-allowed border border-dashed border-creaw-line-strong bg-white/60 text-creaw-faint"
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#F4EEE8] text-creaw-faint"
        >
          <Icon size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="font-heading text-[19px] font-bold leading-tight text-creaw-muted">
            {look.name}
          </h2>
          <p className="text-[13.5px] leading-snug text-creaw-faint sm:truncate">{look.fullName}</p>
          <p className="text-[12.5px] leading-snug text-creaw-faint">
            Ask a system administrator for access.
          </p>
        </div>
        <Lock aria-hidden="true" size={16} className="shrink-0 text-creaw-faint" />
      </div>
    );
  return (
    <Link
      href={href}
      aria-label={`Open ${look.name} — ${look.fullName}`}
      className={cn(
        tileClass,
        "border border-creaw-line bg-white shadow-[0_1px_2px_rgba(74,44,24,.04)] motion-safe:hover:-translate-y-0.5 hover:border-creaw-line-strong hover:shadow-[0_12px_28px_-16px_rgba(74,44,24,.28)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
      )}
    >
      <span
        aria-hidden="true"
        // Soft tint at rest; the pillar's own colour once the card is hovered or focused.
        className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-(--tint) text-(--accent) transition-colors group-hover:bg-(--accent) group-hover:text-white group-focus-visible:bg-(--accent) group-focus-visible:text-white"
        style={{ "--tint": look.tint, "--accent": look.color } as CSSProperties}
      >
        <Icon size={22} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="font-heading text-[19px] font-bold leading-tight">{look.name}</h2>
        <p className="text-[13.5px] font-semibold leading-snug text-creaw-ink-soft sm:truncate">
          {look.fullName}
        </p>
        <p className="line-clamp-2 text-[12.5px] leading-snug text-creaw-faint">{summary}</p>
      </div>
      <ArrowRight
        aria-hidden="true"
        size={18}
        className="shrink-0 text-creaw-faint transition motion-safe:group-hover:translate-x-0.5 group-hover:text-primary"
      />
    </Link>
  );
}

/** A workspace outside the pillars: the cross-pillar overview or Administration. */
function WorkspaceLink({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-3.5 rounded-xl border border-creaw-line bg-white px-4 py-3 transition hover:border-creaw-line-strong hover:shadow-[0_10px_24px_-16px_rgba(74,44,24,.25)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    >
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-creaw-orange-soft text-primary"
      >
        <Icon size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-heading text-base font-bold">{title}</span>
        <span className="truncate text-[12.5px] text-creaw-faint">{description}</span>
      </span>
      <ArrowRight
        aria-hidden="true"
        size={20}
        className="shrink-0 text-creaw-faint transition motion-safe:group-hover:translate-x-1 group-hover:text-primary"
      />
    </Link>
  );
}

/** The page a user lands on after signing in: choose a pillar, the overview or Administration. */
export function WorkspacePicker({
  firstName,
  pillars,
  canOpenOverview,
  canOpenAdministration,
}: {
  firstName: string;
  pillars: readonly PillarWorkspace[];
  canOpenOverview: boolean;
  canOpenAdministration: boolean;
}) {
  const openCount = pillars.filter((pillar) => pillar.enabled).length;
  return (
    <div className="relative mx-auto flex max-w-[1200px] flex-col gap-8 py-2 md:-mb-[72px] md:min-h-[calc(100dvh-120px)] md:py-6">
      {/* The whole page sits on lily white under a faint warm drafting grid that fades towards the edges. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-creaw-surface">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(180,85,46,.07)_1px,transparent_1px),linear-gradient(90deg,rgba(180,85,46,.07)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_75%_75%_at_50%_35%,#000_30%,transparent_100%)]" />
      </div>
      <header className="relative flex flex-col items-center gap-3 text-center">
        <p className="flex items-center gap-2 rounded-full border border-creaw-line bg-white px-3 py-1 text-[12.5px] font-semibold text-primary">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
          Welcome back{firstName ? `, ${firstName}` : ""}
        </p>
        <h1 className="font-heading text-[30px] font-bold leading-[1.1] tracking-tight md:text-[38px]">
          Choose a <span className="text-primary">pillar</span> to work in
        </h1>
        <p className="max-w-[560px] text-[14.5px] leading-relaxed text-creaw-body">
          Each pillar has its own dashboard and menu. You can switch pillars at any time from the
          sidebar.
        </p>
      </header>
      <section aria-label="Pillars" className="relative flex flex-wrap justify-center gap-6">
        {pillars.map((workspace) => (
          <PillarTile key={workspace.look.slug} workspace={workspace} />
        ))}
      </section>
      {openCount === 0 && !canOpenAdministration && (
        <p className="relative rounded-xl border border-creaw-line bg-white p-5 text-center text-sm text-creaw-body">
          Your account has no pillar access yet. Ask a system administrator to assign you a role.
        </p>
      )}
      {(canOpenOverview || canOpenAdministration) && (
        <section aria-label="Other workspaces" className="relative flex flex-col gap-3 md:mt-auto">
          <h2 className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[.14em] text-creaw-faint">
            Across the organisation
            <span aria-hidden="true" className="h-px flex-1 bg-creaw-line" />
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {canOpenOverview && (
              <WorkspaceLink
                href="/dashboard"
                icon={LayoutDashboard}
                title="All-pillar overview"
                description="Reach, referrals and reporting across every pillar you can see"
              />
            )}
            {canOpenAdministration && (
              <WorkspaceLink
                href="/admin"
                icon={Settings2}
                title="Administration"
                description="Users, roles and permissions, pipelines, lookups and the audit log"
              />
            )}
          </div>
        </section>
      )}
    </div>
  );
}
