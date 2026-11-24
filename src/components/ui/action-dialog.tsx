"use client";
import { FormBanner } from "@/components/ui/form-banner";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import { Dialog, DialogBand, DialogContent } from "./dialog";

/**
 * Dialog shell shared by the portal's create/edit/confirm dialogs: the header band
 * (title, description, optional icon), then a scrolling body with the error line,
 * and no dismissal while a save is in flight. The caller owns the form or
 * buttons inside; a closing row of buttons becomes the footer band (globals.css).
 */
export function ActionDialog({
  open,
  busy = false,
  onClose,
  title,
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
  /** Danger tints the header red, for an action that can't be taken back lightly. */
  tone?: "default" | "danger";
  open: boolean;
  /** While true, Escape, the close button and outside clicks are ignored. */
  busy?: boolean;
  onClose: () => void;
  title: ReactNode;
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
        <DialogBand title={title} description={description} icon={icon} tone={tone} />
        <div data-dialog-body className="flex flex-col gap-4 overflow-y-auto px-6 py-[22px]">
          <FormBanner tone="error">{error}</FormBanner>
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
