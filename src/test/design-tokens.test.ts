import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(process.cwd(), "src");

// Palette colours used often enough to deserve a name. Components use the
// token (e.g. `text-psp-muted`) so a palette change is a one-line edit.
const tokens: Record<string, string> = {
  "psp-brand": "#2f62c0",
  "psp-brand-strong": "#244fa0",
  "psp-brand-soft": "#eaf1fc",
  "psp-brand-line": "#c9d8f2",
  "psp-accent": "#f05820",
  "psp-accent-strong": "#b23e0c",
  "psp-accent-soft": "#feefe7",
  "psp-navy": "#243080",
  "psp-sky": "#58b0f8",
  "psp-ink": "#141a3a",
  "psp-ink-soft": "#36405e",
  "psp-body": "#525c78",
  "psp-muted": "#5f6984",
  "psp-faint": "#67718b",
  "psp-canvas": "#f4f6fa",
  "psp-surface": "#fafbfd",
  "psp-line": "#e2e7f0",
  "psp-line-strong": "#d2d9e5",
  "psp-divider": "#ecf0f6",
  "psp-neutral-soft": "#eef1f6",
  "psp-shade": "#e9eff8",
  "psp-danger": "#c0221e",
  "psp-danger-soft": "#fdecea",
  "psp-danger-line": "#f2c4c0",
  "psp-success": "#17734a",
  "psp-success-soft": "#e5f4ec",
  "psp-success-line": "#bfe3cf",
  "psp-warning": "#8f5200",
  "psp-warning-soft": "#fdf1dc",
  "psp-warning-line": "#f2d3a4",
  "psp-info": "#1f5fae",
  "psp-info-soft": "#e8f0fb",
  "psp-info-line": "#c7d7ef",
  "psp-workspace-onboarding": "#e2581e",
  "psp-workspace-collections": "#1f7fc9",
  "psp-workspace-payouts": "#2f62c0",
  "psp-workspace-finance": "#243080",
  "psp-workspace-admin": "#5f6984",
};

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("design tokens", () => {
  const css = readFileSync(join(src, "app/globals.css"), "utf8").toLowerCase();

  it.each(Object.entries(tokens))("defines %s as %s with a Tailwind colour", (name, hex) => {
    expect(css).toContain(`--${name}: ${hex};`);
    expect(css).toContain(`--color-${name}: var(--${name});`);
  });

  it("uses tokens instead of hard-coded palette hex values in class names", () => {
    const palette = new Set(Object.values(tokens));
    const offenders = sources(src).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/-\[(#[0-9a-fA-F]{6})\]/g)]
        .filter((match) => palette.has(match[1].toLowerCase()))
        .map((match) => `${file.slice(src.length + 1)} ${match[0]}`)
    );
    expect(offenders).toEqual([]);
  });
});
