"use client";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Lock, LogOut } from "lucide-react";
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

/**
 * Where a user with several workspaces lands. Built to fit one laptop screen without scrolling: a
 * slim greeting band, the team workspaces in one row (the last one used is marked, not repeated),
 * Administration as a slim row, and one quiet line for workspaces their roles don't open.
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

  return (
    <div className="-mx-4 -mt-4 flex min-h-[calc(100dvh-172px)] flex-col md:-mx-7 md:-mt-[26px]">
      <h1 className="sr-only">Choose a workspace</h1>
      <Greeting firstName={firstName} roles={roles} greeting={greeting} today={today} />
      <div className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col justify-center gap-5 px-4 py-6 md:px-7">
        {open.length === 0 ? (
          <NoWorkspace />
        ) : (
          <>
            {teams.length > 0 && (
              <section aria-labelledby="teams-heading" className="flex flex-col gap-2.5">
                <h2
                  id="teams-heading"
                  className="text-[12px] font-semibold tracking-[.14em] text-psp-faint uppercase"
                >
                  Team workspaces
                </h2>
                <ul
                  className={cn(
                    "grid gap-3.5 sm:grid-cols-2",
                    teams.length === 3 && "xl:grid-cols-3",
                    teams.length >= 4 && "xl:grid-cols-4"
                  )}
                >
                  {teams.map((workspace) => (
                    <li key={workspace.id}>
                      <WorkspaceCard
                        workspace={workspace}
                        grants={grants}
                        lastUsed={workspace.id === resume?.id}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {admin && (
              <section aria-labelledby="platform-heading" className="flex flex-col gap-2.5">
                <h2
                  id="platform-heading"
                  className="text-[12px] font-semibold tracking-[.14em] text-psp-faint uppercase"
                >
                  Platform
                </h2>
                <AdminRow workspace={admin} grants={grants} lastUsed={admin.id === resume?.id} />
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

function Greeting({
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
      className="relative overflow-hidden bg-psp-navy px-4 py-6 md:px-7 md:py-7"
    >
      {/* The logo's swirl, as on the sign-in screen: a sky ring and an orange arc. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 -right-24 size-[300px] rounded-full border-[36px] border-psp-sky opacity-20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 right-20 size-[180px] rounded-full border-2 border-psp-accent/50"
      />
      <div className="relative mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex flex-col-reverse gap-1">
          <p className="font-heading text-[clamp(22px,2.6vw,28px)] leading-tight font-bold text-white">
            {greeting}, {firstName}
          </p>
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-psp-brand-line">
            <CalendarDays size={14} aria-hidden="true" />
            {today}
          </p>
        </div>
        {roles.length > 0 && (
          <ul aria-label="Your roles" className="flex flex-wrap gap-1.5">
            {roles.map((role) => (
              <li
                key={role}
                className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[12px] font-semibold text-white"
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

const cardFrame =
  "group relative flex h-full overflow-hidden rounded-[16px] border bg-white transition-[box-shadow,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-psp-brand-line hover:shadow-[0_14px_32px_-18px_rgba(20,26,58,.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0";

function IconTile({ workspace, size }: { workspace: Workspace; size: number }) {
  return (
    <span
      aria-hidden="true"
      className="relative flex shrink-0 items-center justify-center rounded-[12px]"
      style={{ width: size, height: size, color: workspace.accent }}
    >
      <span
        className="absolute inset-0 rounded-[12px] opacity-10"
        style={{ backgroundColor: workspace.accent }}
      />
      <workspace.icon size={Math.round(size / 2)} strokeWidth={2.2} />
    </span>
  );
}

/** "Last used" on the workspace the user was in last, in place of a separate continue card. */
function LastUsed() {
  return (
    <span className="rounded-full bg-psp-brand-soft px-2 py-0.5 text-[11.5px] font-semibold text-primary">
      Last used
    </span>
  );
}

function featureCount(workspace: Workspace, grants: readonly EffectiveGrant[]) {
  const mine = featuresFor(workspace.id, grants).length;
  return `${mine} of ${WORKSPACE_FEATURES[workspace.id].length} features for your roles`;
}

function WorkspaceCard({
  workspace,
  grants,
  lastUsed,
}: {
  workspace: Workspace;
  grants: readonly EffectiveGrant[];
  lastUsed: boolean;
}) {
  return (
    <Link
      href={workspace.href}
      aria-label={`${workspace.name}${lastUsed ? ", last used" : ""}`}
      className={cn(
        cardFrame,
        // Below xl the card lies flat (icon beside the text) so two rows stay short; from xl, four
        // stand side by side with the icon above the text.
        "grid grid-cols-[auto_1fr_auto] items-start gap-x-4 gap-y-3 p-5 xl:grid-cols-[1fr_auto] xl:p-6",
        lastUsed ? "border-psp-brand-line ring-1 ring-psp-brand-line" : "border-psp-line"
      )}
      style={{ borderTop: `3px solid ${workspace.accent}` }}
    >
      <span className="xl:col-start-1 xl:row-start-1">
        <IconTile workspace={workspace} size={44} />
      </span>
      <span className="flex min-w-0 flex-col gap-1 xl:col-span-2 xl:row-start-2">
        <span className="font-heading text-[17px] font-bold text-psp-ink xl:text-[18px]">
          {workspace.name}
        </span>
        <span className="text-[13.5px] leading-snug text-psp-body">{workspace.tagline}</span>
        <span className="mt-1.5 text-[12px] text-psp-muted">{featureCount(workspace, grants)}</span>
      </span>
      <span className="justify-self-end xl:col-start-2 xl:row-start-1">
        {lastUsed ? (
          <LastUsed />
        ) : (
          <ArrowRight
            size={18}
            aria-hidden="true"
            className="text-psp-faint transition-transform group-hover:translate-x-1 group-hover:text-primary motion-reduce:transition-none"
          />
        )}
      </span>
    </Link>
  );
}

function AdminRow({
  workspace,
  grants,
  lastUsed,
}: {
  workspace: Workspace;
  grants: readonly EffectiveGrant[];
  lastUsed: boolean;
}) {
  return (
    <Link
      href={workspace.href}
      aria-label={`${workspace.name}${lastUsed ? ", last used" : ""}`}
      className={cn(
        cardFrame,
        "items-center gap-3.5 px-5 py-3.5",
        lastUsed ? "border-psp-brand-line ring-1 ring-psp-brand-line" : "border-psp-line"
      )}
    >
      <IconTile workspace={workspace} size={36} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-heading text-[15.5px] font-bold text-psp-ink">{workspace.name}</span>
        <span className="truncate text-[13px] text-psp-body">
          {featuresFor(workspace.id, grants)
            .map((feature) => feature.name)
            .join(" · ")}
        </span>
      </div>
      {lastUsed && <LastUsed />}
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
      className="flex flex-col items-center gap-3 rounded-[16px] border border-psp-line bg-white px-6 py-10 text-center"
    >
      <span
        aria-hidden="true"
        className="flex size-12 items-center justify-center rounded-2xl bg-psp-neutral-soft text-psp-faint"
      >
        <Lock size={24} />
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
