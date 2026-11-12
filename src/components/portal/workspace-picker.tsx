"use client";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Lock, LogOut } from "lucide-react";
import type { EffectiveGrant } from "@/lib/auth/grants";
import { cn } from "@/lib/utils";
import { continueTarget, readLastWorkspace } from "./last-workspace";
import { WORKSPACES, openWorkspaces, type Workspace } from "./workspaces";

/** The saved workspace never changes while the picker is open, so there is nothing to watch. */
const noSubscription = () => () => {};

/**
 * Workspace picker with a welcome card, team workspaces, Administration, and a quiet line for
 * workspaces the user's roles don't open.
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
    <div className="relative isolate -mx-4 -mt-4 -mb-24 flex min-h-[calc(100dvh-72px)] flex-col md:-mx-7 md:-mt-[26px]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 opacity-30"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--psp-line) 1px, transparent 1px), linear-gradient(to bottom, var(--psp-line) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />
      <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col justify-center gap-5 px-4 py-6 md:px-7">
        <h1 className="sr-only">Choose a workspace</h1>
        <Greeting firstName={firstName} roles={roles} greeting={greeting} today={today} />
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
                <ul className="grid gap-4 md:grid-cols-2">
                  {teams.map((workspace) => (
                    <li key={workspace.id}>
                      <WorkspaceCard workspace={workspace} lastUsed={workspace.id === resume?.id} />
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
                <AdminRow workspace={admin} lastUsed={admin.id === resume?.id} />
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
      className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5 card-shade rounded-2xl border border-psp-line bg-linear-to-r from-psp-accent-soft via-white to-psp-brand-soft p-5 md:p-7"
    >
      <div className="min-w-0 flex-1">
        <p className="mb-1.5 text-[11px] font-semibold tracking-[.14em] text-psp-accent-strong uppercase">
          Welcome back
        </p>
        <p className="font-heading text-[clamp(23px,2.6vw,30px)] leading-tight font-bold text-psp-ink">
          {greeting}, {firstName}
        </p>
        <p className="mt-2 flex items-center gap-2 text-[13px] font-medium text-psp-ink-soft">
          <CalendarDays size={15} aria-hidden="true" />
          {today}
        </p>
      </div>
      {roles.length > 0 && (
        <div className="w-full border-t border-psp-line-strong pt-4 md:w-auto md:max-w-[42%] md:border-t-0 md:border-l md:pt-0 md:pl-7">
          <p className="mb-2 text-[11px] font-semibold tracking-[.12em] text-psp-ink-soft uppercase">
            Your roles
          </p>
          <ul aria-label="Your roles" className="flex flex-wrap gap-2">
            {roles.map((role) => (
              <li
                key={role}
                className="rounded-full border border-psp-brand-line bg-psp-brand-soft px-3 py-1 text-[12px] font-semibold text-psp-ink-soft"
              >
                {role}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const cardFrame =
  "card-shade group relative flex h-full overflow-hidden rounded-[16px] border bg-white transition-[box-shadow,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-psp-brand-line hover:shadow-[0_14px_32px_-18px_rgba(20,26,58,.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0";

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

function WorkspaceCard({ workspace, lastUsed }: { workspace: Workspace; lastUsed: boolean }) {
  return (
    <Link
      href={workspace.href}
      aria-labelledby={`${workspace.id}-title`}
      aria-describedby={`${workspace.id}-description`}
      className={cn(
        cardFrame,
        "min-h-[208px] flex-col gap-3 p-5 md:p-6",
        lastUsed ? "border-psp-brand-line ring-1 ring-psp-brand-line" : "border-psp-line"
      )}
      style={{
        borderLeft: `4px solid ${workspace.accent}`,
        // A wash of the workspace's own colour from the top-left corner, fading to white.
        backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${workspace.accent} 14%, white), white 70%)`,
      }}
    >
      <span className="flex w-full items-start justify-between gap-4">
        <span className="flex min-w-0 items-center gap-4">
          <IconTile workspace={workspace} size={48} />
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              id={`${workspace.id}-title`}
              className="font-heading text-[19px] font-bold text-psp-ink"
            >
              {workspace.name}
            </span>
            {lastUsed && <LastUsed />}
          </span>
        </span>
        <ArrowRight
          size={20}
          aria-hidden="true"
          className="mt-1 shrink-0 text-psp-faint transition-transform group-hover:translate-x-1 group-hover:text-primary motion-reduce:transition-none"
        />
      </span>
      <span id={`${workspace.id}-description`} className="flex w-full flex-col gap-1.5">
        <span className="text-[14px] font-semibold leading-snug text-psp-ink-soft">
          {workspace.tagline}
        </span>
        <span className="text-[14px] leading-relaxed text-psp-body">{workspace.description}</span>
      </span>
    </Link>
  );
}

function AdminRow({ workspace, lastUsed }: { workspace: Workspace; lastUsed: boolean }) {
  return (
    <Link
      href={workspace.href}
      aria-labelledby={`${workspace.id}-title`}
      aria-describedby={`${workspace.id}-description`}
      className={cn(
        cardFrame,
        "items-start gap-4 p-4 md:p-5",
        lastUsed ? "border-psp-brand-line ring-1 ring-psp-brand-line" : "border-psp-line"
      )}
      style={{
        borderLeft: `4px solid ${workspace.accent}`,
        backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${workspace.accent} 14%, white), white 70%)`,
      }}
    >
      <IconTile workspace={workspace} size={48} />
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-2">
          <span
            id={`${workspace.id}-title`}
            className="font-heading text-[17px] font-bold text-psp-ink"
          >
            {workspace.name}
          </span>
          {lastUsed && <LastUsed />}
        </span>
        <span id={`${workspace.id}-description`} className="flex flex-col gap-1.5">
          <span className="text-[14px] font-semibold leading-snug text-psp-ink-soft">
            {workspace.tagline}
          </span>
          <span className="text-[14px] leading-relaxed text-psp-body">{workspace.description}</span>
        </span>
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
