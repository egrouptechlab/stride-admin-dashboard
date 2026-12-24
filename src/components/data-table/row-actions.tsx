"use client";
import { EllipsisVertical, type LucideIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface RowAction {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  /** Shown in red below a divider, like the design's closing "Deactivate" or "Withdraw". */
  destructive?: boolean;
}
export function RowActions({ label, actions }: { label: string; actions: readonly RowAction[] }) {
  if (!actions.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Actions for ${label}`}
        className="inline-flex size-8 pointer-coarse:size-11 items-center justify-center rounded-full text-psp-body transition-colors hover:bg-psp-pastel-sky hover:text-primary focus-visible:outline-2 focus-visible:outline-primary aria-expanded:bg-psp-pastel-sky aria-expanded:text-primary"
      >
        <EllipsisVertical aria-hidden="true" size={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-[200px] rounded-xl border border-psp-paper-line p-1.5 shadow-[0_16px_36px_-12px_rgb(26_29_46/0.28)] ring-0"
      >
        {actions.map((action, index) => (
          <div key={action.label}>
            {action.destructive && index > 0 && (
              <DropdownMenuSeparator className="bg-psp-divider" />
            )}
            <DropdownMenuItem
              disabled={action.disabled}
              variant={action.destructive ? "destructive" : "default"}
              onClick={action.onSelect}
              className={
                action.destructive
                  ? "gap-2.5 rounded-lg px-2.5 py-2 pointer-coarse:min-h-11 text-note font-medium"
                  : "group/item gap-2.5 rounded-lg px-2.5 py-2 pointer-coarse:min-h-11 text-note font-medium text-psp-ink-soft focus:bg-psp-pastel-sky focus:text-primary"
              }
            >
              {action.icon && (
                <action.icon
                  aria-hidden="true"
                  className={
                    action.destructive
                      ? "size-4"
                      : "size-4 text-psp-ink-soft group-focus/item:text-primary"
                  }
                />
              )}
              {action.label}
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
