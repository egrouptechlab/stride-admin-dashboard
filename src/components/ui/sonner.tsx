"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from "lucide-react";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="top-right"
      richColors
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          // The same soft-background/strong-text/line-border trio as status badges and alert
          // banners (status-badge.tsx, alert-banner.tsx), so a toast reads as success or failure
          // at a glance instead of blending into a plain white card.
          "--success-bg": "var(--psp-success-soft)",
          "--success-border": "var(--psp-success-line)",
          "--success-text": "var(--psp-success)",
          "--error-bg": "var(--psp-danger-soft)",
          "--error-border": "var(--psp-danger-line)",
          "--error-text": "var(--psp-danger)",
          "--warning-bg": "var(--psp-warning-soft)",
          "--warning-border": "var(--psp-warning-line)",
          "--warning-text": "var(--psp-warning)",
          "--info-bg": "var(--psp-info-soft)",
          "--info-border": "var(--psp-info-line)",
          "--info-text": "var(--psp-info)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
