"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { XIcon } from "lucide-react";

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-psp-ink/50 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean;
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-6 text-body text-popover-foreground shadow-[0_30px_80px_-20px_rgba(20,26,58,.45)] duration-100 outline-none sm:max-w-[520px] data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute right-3.5 top-3 z-10 size-8 rounded-lg text-psp-muted hover:bg-psp-ink/5 hover:text-psp-ink"
                size="icon-sm"
              />
            }
          >
            <XIcon className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="dialog-header" className={cn("flex flex-col gap-2", className)} {...props} />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-6 -mb-6 flex flex-col-reverse gap-2.5 rounded-b-xl border-t border-psp-line bg-psp-table-head/60 px-6 py-3.5 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>Close</DialogPrimitive.Close>
      )}
    </div>
  );
}

/** The icon badge, tinted like the figure cards' icons; white on the danger band so it shows. */
const BAND_BADGE = {
  default: "bg-psp-pastel-sky text-psp-signal ring-1 ring-inset ring-psp-signal/15",
  danger: "bg-white text-psp-danger ring-1 ring-inset ring-psp-danger/20",
} as const;

const BAND = {
  default: "dialog-band",
  danger: "dialog-band-danger",
};
const BAND_LINE = {
  default: "bg-psp-line",
  danger: "bg-psp-danger-line",
};

/**
 * Every dialog's header: a white band over a hairline (pale red for a dangerous action, so only
 * those stand out), an optional tinted icon badge and a short title that names the
 * action ("Approve payout"). What it means goes in the white body below, never here. `aside`
 * holds a header action, e.g. "Copy"; the close button sits top right.
 */
function DialogBand({
  title,
  icon: Icon,
  tone = "default",
  aside,
  className,
}: {
  title: React.ReactNode;
  icon?: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
  tone?: "default" | "danger";
  aside?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="dialog-band"
      className={cn(
        "relative flex shrink-0 items-center gap-3 py-3.5 pr-16 pl-6",
        BAND[tone],
        className
      )}
    >
      {Icon && (
        <span
          aria-hidden="true"
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            BAND_BADGE[tone]
          )}
        >
          <Icon size={16} aria-hidden />
        </span>
      )}
      <DialogTitle className="min-w-0 flex-1 truncate pr-0">{title}</DialogTitle>
      {aside && <div className="shrink-0">{aside}</div>}
      <span
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-x-0 bottom-0 h-px", BAND_LINE[tone])}
      />
    </div>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("pr-10 font-heading text-title font-bold text-psp-ink", className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-body text-psp-body *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogBand,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
