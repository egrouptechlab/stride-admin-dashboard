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

const cardClass =
  "group relative flex min-h-[190px] flex-col gap-4 rounded-2xl border border-t-4 bg-white p-6 text-left transition";

function CardBody({
  icon: Icon,
  name,
  fullName,
  summary,
  color,
  tint,
  enabled,
}: {
  icon: LucideIcon;
  name: string;
  fullName: string;
  summary: string;
  color: string;
  tint: string;
  enabled: boolean;
}) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: tint, color }}
        >
          <Icon size={24} />
        </span>
        {enabled ? (
          <ArrowRight
            aria-hidden="true"
            size={20}
            className="mt-1 text-creaw-faint transition group-hover:translate-x-0.5 group-hover:text-primary"
          />
        ) : (
          <span className="flex items-center gap-1 rounded-full bg-[#F4EEE8] px-2.5 py-1 text-xs font-semibold text-creaw-faint">
            <Lock aria-hidden="true" size={12} />
            No access
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-[22px] font-bold leading-tight">{name}</h2>
        <p className="text-sm font-semibold text-creaw-ink-soft">{fullName}</p>
        <p className="text-[13.5px] leading-snug text-creaw-faint">{summary}</p>
      </div>
      {!enabled && (
        <p className="mt-auto text-[12.5px] leading-snug text-creaw-faint">
          Your role doesn&apos;t include this pillar. Ask a system administrator to add it.
        </p>
      )}
    </>
  );
}

/** One pillar: a link into its workspace, or a locked card when the user's roles don't open it. */
function PillarTile({ workspace }: { workspace: PillarWorkspace }) {
  const { look, enabled, href } = workspace;
  const body = (
    <CardBody
      icon={look.icon}
      name={look.name}
      fullName={look.fullName}
      summary={pillarSummaries[look.slug] ?? ""}
      color={look.color}
      tint={look.tint}
      enabled={enabled}
    />
  );
  if (!enabled)
    return (
      <div
        role="group"
        aria-disabled="true"
        aria-label={`${look.name}, no access`}
        className={cn(cardClass, "cursor-not-allowed border-creaw-line opacity-60 grayscale")}
        style={{ borderTopColor: look.color }}
      >
        {body}
      </div>
    );
  return (
    <Link
      href={href}
      aria-label={`Open ${look.name} — ${look.fullName}`}
      className={cn(
        cardClass,
        "border-creaw-line hover:-translate-y-0.5 hover:shadow-[0_10px_30px_-12px_rgba(74,44,24,.25)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      )}
      style={{ borderTopColor: look.color }}
    >
      {body}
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
      className="group flex items-center gap-4 rounded-2xl border border-creaw-line bg-white p-5 transition hover:border-creaw-line-strong hover:shadow-[0_10px_30px_-14px_rgba(74,44,24,.25)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-creaw-orange-soft text-primary"
      >
        <Icon size={22} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-heading text-lg font-bold">{title}</span>
        <span className="text-[13.5px] text-creaw-faint">{description}</span>
      </span>
      <ArrowRight
        aria-hidden="true"
        size={20}
        className="shrink-0 text-creaw-faint transition group-hover:translate-x-0.5 group-hover:text-primary"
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
    <div className="mx-auto flex max-w-[1180px] flex-col gap-8 py-4 md:py-8">
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold uppercase tracking-[.12em] text-primary">
          Welcome back{firstName ? `, ${firstName}` : ""}
        </p>
        <h1 className="font-heading text-[32px] font-bold leading-tight md:text-[38px]">
          Choose a pillar to work in
        </h1>
        <p className="max-w-[640px] text-[15px] text-creaw-body">
          Each pillar has its own dashboard and menu. You can switch pillars at any time from the
          sidebar.
        </p>
      </div>
      <section aria-label="Pillars" className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {pillars.map((workspace) => (
          <PillarTile key={workspace.look.slug} workspace={workspace} />
        ))}
      </section>
      {openCount === 0 && !canOpenAdministration && (
        <p className="rounded-xl border border-creaw-line bg-white p-5 text-sm text-creaw-body">
          Your account has no pillar access yet. Ask a system administrator to assign you a role.
        </p>
      )}
      {(canOpenOverview || canOpenAdministration) && (
        <section aria-label="Other workspaces" className="flex flex-col gap-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-[.12em] text-[#A39A92]">
            Across the organisation
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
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
