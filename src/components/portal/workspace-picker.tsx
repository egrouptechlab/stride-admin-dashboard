"use client";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Lock, LogOut, Search, Sparkles } from "lucide-react";
import type { EffectiveGrant } from "@/lib/auth/grants";
import { cn } from "@/lib/utils";
import { continueTarget, readLastWorkspace } from "./last-workspace";
import {
  WORKSPACE_FEATURES,
  WORKSPACES,
  featuresFor,
  openWorkspaces,
  type Workspace,
} from "./workspaces";

/** The saved workspace never changes while the picker is open, so there is nothing to watch. */
const noSubscription = () => () => {};

/** Focuses the header's global search, the same box "/" focuses. */
function focusSearch() {
  document.querySelector<HTMLInputElement>('[role="search"] input')?.focus();
}

/**
 * Where a user with several workspaces lands. A brand hero greets them with their roles, the last
 * workspace used is one click away, each team workspace says what this user can do there, and
 * shortcuts reach built pages directly. Workspaces their roles don't open are named once, quietly.
 */
export function WorkspacePicker({
  firstName,
  roles,
  grants,
  greeting,
  today,
}: {
  firstName: string;
  roles: string[];
  grants: readonly EffectiveGrant[];
  /** "Good morning", from the server's EAT clock so it renders the same on both sides. */
  greeting: string;
  /** e.g. "Thursday, 12 Nov 2026" (EAT). */
  today: string;
}) {
  const open = openWorkspaces(grants);
  // Browser storage: none on the server, read after hydration, so both renders agree.
  const lastId = useSyncExternalStore(noSubscription, readLastWorkspace, () => null);
  const resume = continueTarget(lastId, open);
  const teams = open.filter((workspace) => workspace.id !== "admin");
  const admin = open.find((workspace) => workspace.id === "admin");
  const locked = WORKSPACES.filter((workspace) => !open.includes(workspace));
  const shortcuts = open
    .flatMap((workspace) =>
      featuresFor(workspace.id, grants)
        .filter((feature) => feature.href)
        .map((feature) => ({ ...feature, workspace }))
    )
    .slice(0, 4);

  return (
    <div className="relative -mx-4 -mt-4 min-h-[calc(100dvh-70px)] bg-[radial-gradient(circle,var(--psp-line)_1px,transparent_1px)] [background-size:22px_22px] px-4 pb-16 md:-mx-7 md:-mt-[26px] md:px-7">
      <h1 className="sr-only">Choose a workspace</h1>
      <Hero firstName={firstName} roles={roles} greeting={greeting} today={today} />

      <div className="mx-auto -mt-10 flex max-w-[1120px] flex-col gap-6">
        {open.length === 0 ? (
          <NoWorkspace />
        ) : (
          <>
            <QuickBar shortcuts={shortcuts} />
            {resume && <ContinueCard workspace={resume} grants={grants} />}
            {teams.length > 0 && (
              <section aria-labelledby="teams-heading" className="flex flex-col gap-3">
                <h2
                  id="teams-heading"
                  className="text-[12px] font-semibold tracking-[.14em] text-psp-faint uppercase"
                >
                  Team workspaces
                </h2>
                <ul className="grid gap-4 md:grid-cols-2">
                  {teams.map((workspace) => (
                    <li key={workspace.id}>
                      <WorkspaceCard workspace={workspace} grants={grants} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {admin && (
              <section aria-labelledby="platform-heading" className="flex flex-col gap-3">
                <h2
                  id="platform-heading"
                  className="text-[12px] font-semibold tracking-[.14em] text-psp-faint uppercase"
                >
                  Platform
                </h2>
                <AdminRow workspace={admin} grants={grants} />
              </section>
            )}
            {locked.length > 0 && (
              <p className="flex items-center gap-2 text-[13px] text-psp-muted">
                <Lock size={14} aria-hidden="true" className="shrink-0" />
                {locked.map((workspace) => workspace.name).join(", ")}{" "}
                {locked.length === 1 ? "isn't" : "aren't"} part of your roles. Ask your account
                administrator if you need access.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Hero({
  firstName,
  roles,
  greeting,
  today,
}: {
  firstName: string;
  roles: string[];
  greeting: string;
  today: string;
}) {
  return (
    <section
      aria-label="Welcome"
      className="relative -mx-4 overflow-hidden bg-psp-navy px-4 pt-9 pb-20 md:-mx-7 md:px-7"
    >
      {/* The logo's swirl, as on the sign-in screen: a sky ring and an orange arc. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 -right-24 size-[360px] rounded-full border-[40px] border-psp-sky opacity-20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-16 size-[220px] rounded-full border-2 border-psp-accent/50"
      />
      <div className="relative mx-auto flex max-w-[1120px] flex-col gap-3">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-psp-brand-line">
          <CalendarDays size={15} aria-hidden="true" />
          {today}
        </p>
        <p className="font-heading text-[clamp(26px,4vw,38px)] leading-tight font-bold text-white">
          {greeting}, {firstName}
        </p>
        <p className="max-w-[620px] text-[15px] text-psp-brand-line">
          Pick up where the work is. Each workspace has its own menu; switch any time from the
          sidebar.
        </p>
        {roles.length > 0 && (
          <ul aria-label="Your roles" className="mt-1 flex flex-wrap gap-2">
            {roles.map((role) => (
              <li
                key={role}
                className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[12.5px] font-semibold text-white"
              >
                {role}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function QuickBar({
  shortcuts,
}: {
  shortcuts: { id: string; name: string; href?: string; workspace: Workspace }[];
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[18px] border border-psp-line bg-white p-3 shadow-[0_18px_40px_-24px_rgba(20,26,58,.45)] md:flex-row md:items-center">
      <button
        type="button"
        onClick={focusSearch}
        className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-[12px] border border-psp-line-strong bg-psp-canvas px-4 text-left text-[14.5px] text-psp-faint hover:border-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary"
      >
        <Search size={19} aria-hidden="true" className="shrink-0 text-primary" />
        <span className="truncate">Find a merchant, reference, receipt, phone number or id</span>
        <kbd className="ml-auto hidden rounded border border-psp-line bg-white px-1.5 text-[11px] text-psp-faint sm:inline">
          /
        </kbd>
      </button>
      {shortcuts.length > 0 && (
        <nav aria-label="Shortcuts" className="flex flex-wrap gap-2">
          {shortcuts.map((shortcut) => (
            <Link
              key={shortcut.id}
              href={shortcut.href!}
              className="inline-flex h-12 items-center gap-2 rounded-[12px] border border-psp-line px-4 text-[13.5px] font-semibold text-psp-ink-soft hover:border-psp-brand-line hover:bg-psp-brand-soft focus-visible:outline-2 focus-visible:outline-primary"
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{ backgroundColor: shortcut.workspace.accent }}
              />
              {shortcut.name}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

/** "3 of 11 features for your roles", and the first few of them as chips. */
function FeatureSummary({
  workspace,
  grants,
  chips = 3,
}: {
  workspace: Workspace;
  grants: readonly EffectiveGrant[];
  chips?: number;
}) {
  const mine = featuresFor(workspace.id, grants);
  const all = WORKSPACE_FEATURES[workspace.id].length;
  return (
    <div className="flex flex-col gap-2">
      <ul
        aria-label={`${workspace.name} features for your roles`}
        className="flex flex-wrap gap-1.5"
      >
        {mine.slice(0, chips).map((feature) => (
          <li
            key={feature.id}
            className="rounded-md bg-psp-neutral-soft px-2 py-0.5 text-[12px] font-semibold text-psp-body"
          >
            {feature.name}
          </li>
        ))}
        {mine.length > chips && (
          <li className="rounded-md px-1 py-0.5 text-[12px] font-semibold text-psp-muted">
            +{mine.length - chips} more
          </li>
        )}
      </ul>
      <p className="text-[12.5px] text-psp-muted">
        {mine.length} of {all} features for your roles
      </p>
    </div>
  );
}

/** Reserved for the workspace's live figures (approvals waiting, suspense past SLA…). */
function FiguresSlot() {
  return (
    <p className="flex items-center gap-1.5 rounded-[10px] border border-dashed border-psp-line-strong px-3 py-2 text-[12.5px] text-psp-muted">
      <Sparkles size={14} aria-hidden="true" className="shrink-0" />
      Live figures arrive with this workspace&apos;s dashboard
    </p>
  );
}

const cardFrame =
  "group relative flex h-full flex-col gap-4 overflow-hidden rounded-[18px] border border-psp-line bg-white p-5 transition-[box-shadow,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-psp-brand-line hover:shadow-[0_16px_36px_-18px_rgba(20,26,58,.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0";

function AccentBar({ workspace }: { workspace: Workspace }) {
  return (
    <span
      aria-hidden="true"
      className="absolute inset-y-0 left-0 w-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      style={{ backgroundColor: workspace.accent }}
    />
  );
}

function IconTile({ workspace, size = 48 }: { workspace: Workspace; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="relative flex shrink-0 items-center justify-center rounded-[14px]"
      style={{ width: size, height: size, color: workspace.accent }}
    >
      <span
        className="absolute inset-0 rounded-[14px] opacity-10"
        style={{ backgroundColor: workspace.accent }}
      />
      <workspace.icon size={Math.round(size / 2)} strokeWidth={2.2} />
    </span>
  );
}

function WorkspaceCard({
  workspace,
  grants,
}: {
  workspace: Workspace;
  grants: readonly EffectiveGrant[];
}) {
  return (
    <Link href={workspace.href} className={cardFrame}>
      <AccentBar workspace={workspace} />
      <div className="flex items-start gap-4">
        <IconTile workspace={workspace} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-heading text-[19px] font-bold text-psp-ink">{workspace.name}</span>
          <span className="text-[13px] text-psp-body">{workspace.description}</span>
        </div>
        <ArrowRight
          size={20}
          aria-hidden="true"
          className="mt-1 shrink-0 text-psp-faint transition-transform group-hover:translate-x-1 group-hover:text-primary motion-reduce:transition-none"
        />
      </div>
      <FeatureSummary workspace={workspace} grants={grants} />
      <div className="mt-auto">
        <FiguresSlot />
      </div>
    </Link>
  );
}

function ContinueCard({
  workspace,
  grants,
}: {
  workspace: Workspace;
  grants: readonly EffectiveGrant[];
}) {
  return (
    <Link
      href={workspace.href}
      className={cn(cardFrame, "md:flex-row md:items-center md:gap-6")}
      style={{ borderLeft: `4px solid ${workspace.accent}` }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <IconTile workspace={workspace} size={56} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[12px] font-semibold tracking-[.14em] text-psp-faint uppercase">
            Continue where you left off
          </span>
          <span className="font-heading text-[22px] font-bold text-psp-ink">{workspace.name}</span>
          <span className="text-[13px] text-psp-muted">{workspace.team}</span>
        </div>
      </div>
      <div className="md:max-w-[420px]">
        <FeatureSummary workspace={workspace} grants={grants} chips={4} />
      </div>
      <span className="inline-flex h-11 shrink-0 items-center gap-2 self-start rounded-[10px] bg-primary px-4 text-[14px] font-semibold text-white group-hover:bg-psp-brand-strong md:self-center">
        Continue in {workspace.name}
        <ArrowRight size={18} aria-hidden="true" />
      </span>
    </Link>
  );
}

function AdminRow({
  workspace,
  grants,
}: {
  workspace: Workspace;
  grants: readonly EffectiveGrant[];
}) {
  return (
    <Link href={workspace.href} className={cn(cardFrame, "flex-row items-center gap-4 p-4")}>
      <AccentBar workspace={workspace} />
      <IconTile workspace={workspace} size={40} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-heading text-[16px] font-bold text-psp-ink">{workspace.name}</span>
        <span className="truncate text-[13px] text-psp-body">{workspace.description}</span>
      </div>
      <span className="hidden text-[12.5px] text-psp-muted sm:inline">
        {featuresFor(workspace.id, grants)
          .map((feature) => feature.name)
          .join(" · ")}
      </span>
      <ArrowRight
        size={18}
        aria-hidden="true"
        className="shrink-0 text-psp-faint transition-transform group-hover:translate-x-1 group-hover:text-primary motion-reduce:transition-none"
      />
    </Link>
  );
}

function NoWorkspace() {
  return (
    <section
      aria-labelledby="no-workspace"
      className="flex flex-col items-center gap-3 rounded-[18px] border border-psp-line bg-white px-6 py-12 text-center shadow-[0_18px_40px_-24px_rgba(20,26,58,.45)]"
    >
      <span
        aria-hidden="true"
        className="flex size-14 items-center justify-center rounded-2xl bg-psp-neutral-soft text-psp-faint"
      >
        <Lock size={26} />
      </span>
      <h2 id="no-workspace" className="font-heading text-xl font-bold text-psp-ink">
        No workspace yet
      </h2>
      <p className="max-w-[440px] text-[14.5px] text-psp-body">
        Your account is active, but none of your roles opens a workspace. Ask your account
        administrator to assign the role your team uses.
      </p>
      <p className="flex items-center gap-1.5 text-[13px] text-psp-muted">
        <LogOut size={14} aria-hidden="true" />
        Sign out from the account menu at the top right.
      </p>
    </section>
  );
}
