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
  "psp-accent-line": "#f6cdb8",
  "psp-accent-solid": "#c2410c",
  "psp-header": "#fbf1ea",
  "psp-navy": "#243080",
  "psp-sky": "#58b0f8",
  "psp-ink": "#1b1e24",
  "psp-ink-soft": "#3d4148",
  "psp-body": "#4e525a",
  "psp-muted": "#5c6068",
  "psp-faint": "#656971",
  "psp-canvas": "#f6f7f9",
  "psp-surface": "#fbfbfc",
  "psp-line": "#e4e7eb",
  "psp-line-strong": "#d2d6dc",
  "psp-divider": "#edeff2",
  "psp-neutral-soft": "#eff1f3",
  "psp-shade": "#eceef2",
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
  "psp-workspace-onboarding": "#0e7c86",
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

  describe("palette (logo colours on neutral grey)", () => {
    const text = [
      "psp-ink",
      "psp-ink-soft",
      "psp-body",
      "psp-muted",
      "psp-faint",
      "psp-brand",
      "psp-accent-strong",
    ];
    const backgrounds = ["psp-canvas", "psp-surface", "psp-shade", "psp-neutral-soft"];
    // The header's wash runs from accent-soft to brand-soft, so text there must hold on both.
    const tints = ["psp-accent-soft", "psp-brand-soft", "psp-header"];

    it.each(text)("keeps %s text at WCAG AA on white and every neutral background", (name) => {
      for (const background of [...backgrounds, ...tints])
        expect(contrast(tokens[name], tokens[background]), background).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tokens[name], "#ffffff")).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps white text at WCAG AA on the orange and blue buttons", () => {
      expect(contrast("#ffffff", tokens["psp-accent-solid"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#ffffff", tokens["psp-accent-strong"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#ffffff", tokens["psp-brand"])).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps text, surfaces and lines neutral grey rather than blue-grey", () => {
      const neutrals = [
        ...text.slice(0, 5),
        ...backgrounds,
        "psp-line",
        "psp-line-strong",
        "psp-divider",
      ];
      const tinted = neutrals.filter((name) => {
        const [r, , b] = [1, 3, 5].map((i) => parseInt(tokens[name].slice(i, i + 2), 16));
        return b - r > 12;
      });
      expect(tinted).toEqual([]);
    });

    it("leaves orange to the brand: no workspace accent is orange, and each is visible on white", () => {
      const workspaces = Object.keys(tokens).filter((name) => name.startsWith("psp-workspace-"));
      for (const name of workspaces) {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(tokens[name].slice(i, i + 2), 16));
        expect(r > g && r > b, `${name} is orange or red`).toBe(false);
        expect(contrast(tokens[name], "#ffffff"), name).toBeGreaterThanOrEqual(3);
      }
    });
  });
});
