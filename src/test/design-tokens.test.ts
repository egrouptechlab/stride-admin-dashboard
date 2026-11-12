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
  "psp-shade": "#dde6f4",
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

/** WCAG 2.x contrast ratio between two `#rrggbb` colours. */
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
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

  describe("shaded chrome (psp-shade)", () => {
    const shade = tokens["psp-shade"];

    it("stands apart from the page canvas so the header reads as a band", () => {
      expect(contrast(shade, tokens["psp-canvas"])).toBeGreaterThanOrEqual(1.15);
    });

    it.each(["psp-ink", "psp-ink-soft", "psp-brand"])("keeps %s text at WCAG AA on it", (name) => {
      expect(contrast(shade, tokens[name])).toBeGreaterThanOrEqual(4.5);
    });

    it("has no muted or faint text on shaded surfaces, which would fall below AA", () => {
      // The part of each file drawn on the shade: the header, the user-menu trigger (its
      // popover is white) and the picker's welcome card.
      const between = (source: string, start: string, end: string) => {
        const from = source.indexOf(start);
        expect(from, `"${start}" not found`).toBeGreaterThanOrEqual(0);
        const to = source.indexOf(end, from);
        expect(to, `"${end}" not found after "${start}"`).toBeGreaterThan(from);
        return source.slice(from, to);
      };
      const shaded: Record<string, (source: string) => string> = {
        "components/portal/portal-header.tsx": (source) => source,
        "components/portal/user-menu.tsx": (source) => between(source, "<button", "{menuOpen &&"),
        "components/portal/workspace-picker.tsx": (source) =>
          between(source, 'aria-label="Welcome"', "</section>"),
      };
      // Icons may stay faint (3:1 is enough for UI); text may not.
      const offenders = Object.entries(shaded).flatMap(([file, region]) =>
        [
          ...region(readFileSync(join(src, file), "utf8")).matchAll(
            /<(p|span)[^>]*text-psp-(muted|faint)/g
          ),
        ].map((match) => `${file}: ${match[0].slice(0, 50)}`)
      );
      expect(offenders).toEqual([]);
    });
  });
});
