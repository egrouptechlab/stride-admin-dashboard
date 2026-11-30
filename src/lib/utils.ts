import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/*
 * tailwind-merge only knows Tailwind's own sizes. Without this, it reads our type scale
 * (`text-caption` … `text-display`, globals.css) as text colours, so `text-caption text-psp-muted`
 * loses its size and the text falls back to the inherited one.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["caption", "note", "body", "title", "heading", "figure", "display"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
