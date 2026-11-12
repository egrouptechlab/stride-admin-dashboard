"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, History, LogOut, User, UserCog } from "lucide-react";
import type { SessionUser } from "@/lib/auth/session";
import { logoutAction } from "@/lib/auth/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { titleCase } from "@/lib/format";
import { ActionDialog } from "@/components/ui/action-dialog";
import { usePopover } from "./use-popover";

const itemClass =
  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-psp-ink-soft hover:bg-accent";

/** Avatar button with the user's roles, a profile summary, shortcuts and sign-out. */
export function UserMenu({
  user,
  canManageUsers,
  canViewAudit,
  scope = "—",
}: {
  user: SessionUser;
  canManageUsers: boolean;
  canViewAudit: boolean;
  /** The workspaces the user can open, e.g. "Payouts, Finance". */
  scope?: string;
}) {
  const router = useRouter();
  const { ref: popoverRef, open: menuOpen, toggle: toggleMenu, close: closeMenu } = usePopover();
  const [dialog, setDialog] = useState<"profile" | "sign-out" | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const roleLine = user.roles.length ? user.roles.join(" + ") : "Onwards PSP Back Office";

  const openDialog = (next: "profile" | "sign-out") => {
    closeMenu();
    setError("");
    setDialog(next);
  };

  async function signOut(allDevices = false) {
    setSigningOut(true);
    try {
      await logoutAction(allDevices);
      router.push("/login");
      router.refresh();
    } catch {
      setError("Could not sign out. Please try again.");
      setSigningOut(false);
    }
  }

  return (
    <div ref={popoverRef} className="relative">
      <button
        type="button"
        aria-label={`Account for ${user.name}`}
        aria-expanded={menuOpen}
        onClick={toggleMenu}
        disabled={signingOut}
        className="flex items-center gap-3 border-l border-psp-line pl-3 text-left"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-[15px] font-bold text-white">
          {user.initials}
        </span>
        <span className="hidden min-w-0 max-w-[130px] flex-col leading-tight xl:flex">
          <span className="truncate text-[14.5px] font-semibold">{user.name}</span>
          <span className="truncate text-[12.5px] text-psp-ink-soft">{roleLine}</span>
        </span>
        <ChevronDown size={18} aria-hidden="true" className="hidden text-psp-faint sm:block" />
      </button>
      {menuOpen && (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 top-[54px] z-30 w-[min(310px,calc(100vw-2rem))] rounded-[14px] border border-psp-line bg-white p-1.5 shadow-[0_16px_40px_-12px_rgba(34,28,24,.25)]"
        >
          <div className="mb-1 border-b border-psp-divider px-3 pb-3 pt-2.5">
            <p className="font-semibold">{user.name}</p>
            <p className="text-[12.5px] text-psp-faint">{user.email}</p>
          </div>
          <button type="button" className={itemClass} onClick={() => openDialog("profile")}>
            <User size={18} aria-hidden="true" className="text-psp-faint" />
            My profile
          </button>
          {canManageUsers && (
            <Link href="/admin/staff" className={itemClass} onClick={closeMenu}>
              <UserCog size={18} aria-hidden="true" className="text-psp-faint" />
              Staff accounts
            </Link>
          )}
          {canViewAudit && (
            <Link
              href={`/audit?user_account_id=${user.id}`}
              className={itemClass}
              onClick={closeMenu}
            >
              <History size={18} aria-hidden="true" className="text-psp-faint" />
              My activity
            </Link>
          )}
          <div className="mx-1 my-1.5 h-px bg-psp-divider" />
          <button type="button" className={itemClass} onClick={() => openDialog("sign-out")}>
            <LogOut size={18} aria-hidden="true" className="text-psp-faint" />
            Sign out
          </button>
        </div>
      )}
      <ActionDialog
        open={dialog === "profile"}
        onClose={() => setDialog(null)}
        title="My profile"
        description={[user.name, user.username].filter(Boolean).join(" · ")}
        className="sm:max-w-[640px]"
      >
        <div className="flex items-center gap-3.5">
          <span className="flex size-[52px] shrink-0 items-center justify-center rounded-full bg-primary text-[17px] font-bold text-white">
            {user.initials}
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="font-heading text-xl font-bold">{user.name}</span>
            <span className="text-[13px] text-psp-faint">{roleLine}</span>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["First name", user.firstName],
              ["Middle name", user.middleName || "—"],
              ["Last name", user.lastName],
              ["Username", user.username ?? "—"],
              ["Work email", user.email || "—"],
              ["Phone number", user.phone || "—"],
              ["Roles", user.roles.join(", ") || "—"],
              ["Workspaces", scope],
              ["Status", user.status ? titleCase(user.status) : "—"],
            ] as const
          ).map(([label, value]) => (
            <label key={label} className="block text-sm">
              {label}
              <input readOnly value={value} className={`${fieldClass} bg-psp-surface`} />
            </label>
          ))}
        </div>
        <div>
          <span className="mr-auto flex items-center gap-1.5 text-[12.5px] text-psp-faint">
            <History size={16} aria-hidden="true" />
            {canManageUsers
              ? "Change account details in Staff accounts"
              : "Ask a PSP administrator to change these details"}
          </span>
          {canManageUsers && (
            <Link
              href="/admin/staff"
              onClick={() => setDialog(null)}
              className={buttonVariants({ variant: "outline" })}
            >
              Open Staff accounts
            </Link>
          )}
          <Button onClick={() => setDialog(null)}>Close</Button>
        </div>
      </ActionDialog>
      <ActionDialog
        open={dialog === "sign-out"}
        busy={signingOut}
        onClose={() => setDialog(null)}
        title="Sign out?"
        description="Sign out on this device or end every active session? Unsaved changes will be lost."
        error={error}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={signingOut} onClick={() => setDialog(null)}>
            Cancel
          </Button>
          <Button variant="outline" disabled={signingOut} onClick={() => void signOut(true)}>
            Sign out all devices
          </Button>
          <Button disabled={signingOut} onClick={() => void signOut()}>
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </ActionDialog>
    </div>
  );
}
