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
  dock = "center",
  drawerWidth = "default",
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
  /** "wide" (720px) suits two-column forms; "large" (840px) suits longer ones. Ignored when `dock` is "right" — use `drawerWidth` instead. */
  size?: "default" | "wide" | "large";
  /** "right" docks the dialog as a full-height panel flush with the viewport's right edge, like the record drawer; "center" (default) keeps the floating centered dialog. */
  dock?: "center" | "right";
  /** Only with `dock: "right"`: "default" (600px) or "wide" (750px). */
  drawerWidth?: "default" | "wide";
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
          "flex flex-col gap-0 overflow-hidden p-0",
          dock === "center" && [
            "max-h-[calc(100dvh-3rem)]",
            size === "wide" && "sm:max-w-[720px]",
            size === "large" && "sm:max-w-[840px]",
          ],
          dock === "right" && [
            "left-auto right-0 top-0 h-dvh max-h-none max-w-none translate-x-0 translate-y-0 rounded-none shadow-[-20px_0_50px_-20px_rgba(20,26,58,.35)] sm:max-w-none",
            drawerWidth === "wide" ? "w-[min(750px,100vw)]" : "w-[min(600px,100vw)]",
          ],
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
