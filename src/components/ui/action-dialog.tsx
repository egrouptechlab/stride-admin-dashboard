"use client";
import { FormBanner } from "@/components/ui/form-banner";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import { Dialog, DialogBand, DialogContent, DialogDescription } from "./dialog";

/**
 * Dialog shell shared by the portal's create/edit/confirm dialogs: the header band
 * (a short title and optional icon), then a white scrolling body that opens with the summary
 * and description, then the error line,
 * and no dismissal while a save is in flight. The caller owns the form or
 * buttons inside; a closing row of buttons becomes the footer band (globals.css).
 */
export function ActionDialog({
  open,
  busy = false,
  onClose,
  title,
  summary,
  description,
  error,
  size = "default",
  icon,
  tone = "default",
  className,
  children,
}: {
  /** A badge beside the title: what kind of action this is. */
  icon?: LucideIcon;
  /** Danger tints the header red: every confirmation takes it. Forms keep the white header. */
  tone?: "default" | "danger";
  open: boolean;
  /** While true, Escape, the close button and outside clicks are ignored. */
  busy?: boolean;
  onClose: () => void;
  /** Short, naming the action: "Approve payout", "Edit address". */
  title: ReactNode;
  /** The question or subject in full, first in the body: "Approve KES 250,000 to ••••7731?" */
  summary?: ReactNode;
  /** What happens, in the body under the summary. */
  description: ReactNode;
  error?: string;
  /** "wide" (720px) suits two-column forms; "large" (840px) suits longer ones. */
  size?: "default" | "wide" | "large";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent
        className={cn(
          "flex max-h-[calc(100dvh-3rem)] flex-col gap-0 overflow-hidden p-0",
          size === "wide" && "sm:max-w-[720px]",
          size === "large" && "sm:max-w-[840px]",
          className
        )}
      >
        <DialogBand title={title} icon={icon} tone={tone} />
        <div
          data-dialog-body
          className="flex flex-col gap-4 overflow-y-auto bg-white px-6 py-[22px]"
        >
          {(summary || description) && (
            <div className="flex flex-col gap-1.5">
              {summary && <p className="text-title font-semibold text-psp-ink">{summary}</p>}
              {description && <DialogDescription render={<div />}>{description}</DialogDescription>}
            </div>
          )}
          <FormBanner tone="error">{error}</FormBanner>
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
