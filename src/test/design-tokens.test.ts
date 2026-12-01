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
  "psp-header": "#ece8e1",
  "psp-navy": "#243080",
  "psp-sky": "#58b0f8",
  "psp-ink": "#211c19",
  "psp-ink-soft": "#443c36",
  "psp-body": "#554c45",
  "psp-muted": "#655c55",
  "psp-faint": "#6e645d",
  "psp-canvas": "#f7f6f4",
  "psp-surface": "#fcfbf9",
  "psp-line": "#e7e2dc",
  "psp-line-strong": "#d6d0c9",
  "psp-field-line": "#8a8179",
  "psp-divider": "#f0ece7",
  "psp-neutral-soft": "#eff1f3",
  "psp-shade": "#eeeae5",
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
  "psp-table-head": "#e8ebf0",
  "psp-workspace-onboarding": "#0e7c86",
  "psp-workspace-collections": "#1f7fc9",
  "psp-workspace-payouts": "#7a3f97",
  "psp-workspace-finance": "#243080",
  "psp-workspace-admin": "#5f6984",
  "psp-series-blue": "#3563e9",
  "psp-series-teal": "#0e7c86",
  "psp-series-violet": "#7a3f97",
  "psp-series-orange": "#f05820",
  "psp-series-amber": "#d79a1e",
  "psp-series-grey": "#9aa0a8",
  "psp-login-navy": "#2e2a47",
  "psp-login-navy-strong": "#221f36",
  "psp-login-link": "#b4470f",
  "psp-sidebar": "#efebe4",
  "psp-sidebar-line": "#e2ddd4",
  "psp-nav-hover": "#f7f4ef",
  "psp-signal": "#3563e9",
  "psp-paper-line": "#e9e4de",
  "psp-pastel-sky": "#e9f0ff",
  "psp-pastel-mint": "#e6f7ef",
  "psp-pastel-lilac": "#efeafe",
  "psp-pastel-peach": "#fff0e5",
  "psp-pastel-amber": "#fff6dc",
  "psp-pastel-grey": "#f0f1f5",
  "psp-pop-mint": "#1f9d63",
  "psp-pop-lilac": "#7353e8",
  "psp-pop-peach": "#e8772e",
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

/** OKLab distance ×100 between two `#rrggbb` colours: under ~2 they read as the same tint. */
function tintDistance(a: string, b: string) {
  const oklab = (hex: string) => {
    const [r, g, bl] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const [x, y] = [oklab(a), oklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100;
}

describe("design tokens", () => {
  const css = readFileSync(join(src, "app/globals.css"), "utf8").toLowerCase();

  it.each(Object.entries(tokens))("defines %s as %s with a Tailwind colour", (name, hex) => {
    expect(css).toContain(`--${name}: ${hex};`);
    expect(css).toContain(`--color-${name}: var(--${name});`);
  });

  it("draws field outlines at 3:1 or more on white and canvas (WCAG 1.4.11)", () => {
    expect(contrast(tokens["psp-field-line"], "#ffffff")).toBeGreaterThanOrEqual(3);
    expect(contrast(tokens["psp-field-line"], tokens["psp-canvas"])).toBeGreaterThanOrEqual(3);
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

  describe("type scale and shape", () => {
    // Seven steps, from caption to display. Each is a token with its own line height, so a
    // size never drifts by half a pixel from screen to screen.
    const scale: Record<string, [string, string]> = {
      caption: ["12px", "16px"],
      note: ["13px", "18px"],
      body: ["14px", "20px"],
      title: ["16px", "22px"],
      heading: ["20px", "26px"],
      figure: ["26px", "32px"],
      display: ["34px", "40px"],
    };
    const offending = (pattern: RegExp) =>
      sources(src).flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(pattern)].map(
          (match) => `${file.slice(src.length + 1)} ${match[0]}`
        )
      );

    it.each(Object.entries(scale))("defines text-%s as %j", (name, [size, leading]) => {
      expect(css).toContain(`--text-${name}: ${size};`);
      expect(css).toContain(`--text-${name}--line-height: ${leading};`);
    });

    it("sizes text only from the scale: no pixel sizes, no Tailwind's own steps", () => {
      expect(offending(/\btext-\[\d[\d.]*px\]/g)).toEqual([]);
      expect(offending(/(?<![\w-])text-(?:xs|sm|base|lg|xl|[2-9]xl)(?![\w-])/g)).toEqual([]);
    });

    it("gives every card one corner radius", () => {
      expect(offending(/\brounded-(?:2xl|3xl|\[(?:1[3-9]|[2-9]\d)px\])/g)).toEqual([]);
    });

    it("sets money and big figures in Inter, the one typeface, with tabular numerals", () => {
      const layout = readFileSync(join(src, "app/layout.tsx"), "utf8");
      expect(layout).not.toMatch(/IBM_Plex_Sans/);
      expect(css).toContain("--font-figures: var(--font-inter)");
      expect(css).toMatch(
        /@utility figures \{[^}]*font-family: var\(--font-figures\)[^}]*tabular-nums/
      );
    });
  });

  describe("surfaces", () => {
    const lines = () =>
      sources(src).flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .map((line) => [file.slice(src.length + 1), line] as const)
      );

    it("shades and lifts cards only through the shared surface utilities", () => {
      expect(css).not.toContain("card-shade");
      // One white card and one flat page ground: no tints, no washes, no tint rotation.
      expect(css).toMatch(/@utility surface-card \{[^}]*background: #ffffff;/);
      expect(css).toMatch(/@utility page-wash \{\s*background: var\(--psp-canvas\);\s*\}/);
      expect(css).not.toContain("--card-tint");
      expect(css).not.toContain("workspace-shade");
      // A bordered card takes surface-card, never a flat white of its own.
      const flat = lines().filter(
        ([file, line]) =>
          !file.startsWith("components/dashboard/") &&
          line.includes("rounded-xl") &&
          /\bborder\b/.test(line) &&
          /(?<![\w:/-])bg-white(?![\w/-])/.test(line)
      );
      expect(flat).toEqual([]);
    });

    it("washes no surface with a gradient except the portal header and the dashboards' cards; the orange-to-blue stripe is the identity mark", () => {
      const headerWash = "from-psp-accent-soft to-psp-brand-soft";
      const washed = lines().filter(
        ([file, line]) =>
          line.includes("linear-gradient(") ||
          (/bg-linear-to-/.test(line) &&
            !line.includes("from-psp-accent to-psp-brand") &&
            !file.startsWith("components/dashboard/") &&
            !(file.endsWith("components/portal/portal-header.tsx") && line.includes(headerWash)))
      );
      expect(washed).toEqual([]);
    });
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
    const backgrounds = [
      "psp-canvas",
      "psp-surface",
      "psp-shade",
      "psp-neutral-soft",
      "psp-table-head",
    ];
    // The header's wash runs from accent-soft to brand-soft, so text there must hold on both;
    // the sidebar's text sits on its warm stone ground and hover tone.
    const tints = [
      "psp-accent-soft",
      "psp-brand-soft",
      "psp-header",
      "psp-sidebar",
      "psp-nav-hover",
    ];

    it.each(text)("keeps %s text at WCAG AA on white and every neutral background", (name) => {
      for (const background of [...backgrounds, ...tints])
        expect(contrast(tokens[name], tokens[background]), background).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tokens[name], "#ffffff")).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps dashboard tile text at WCAG AA on every pastel, and white on the signal pill", () => {
      const pastels = Object.keys(tokens).filter((name) => name.startsWith("psp-pastel-"));
      for (const pastel of pastels)
        for (const name of ["psp-ink", "psp-ink-soft", "psp-muted"])
          expect(
            contrast(tokens[name], tokens[pastel]),
            `${name} on ${pastel}`
          ).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#ffffff", tokens["psp-signal"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tokens["psp-brand"], tokens["psp-pastel-sky"])).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps the sign-in screens at WCAG AA: text on the canvas, white on the navy button, the link on white", () => {
      for (const name of ["psp-ink", "psp-ink-soft", "psp-muted"])
        expect(contrast(tokens[name], tokens["psp-canvas"]), name).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#ffffff", tokens["psp-login-navy"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tokens["psp-login-link"], "#ffffff")).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps white text at WCAG AA on the orange and blue buttons", () => {
      expect(contrast("#ffffff", tokens["psp-accent-solid"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#ffffff", tokens["psp-accent-strong"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#ffffff", tokens["psp-brand"])).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps table and panel headers apart from the status tints and the orange highlight", () => {
      const tints = [
        "psp-accent-soft",
        "psp-warning-soft",
        "psp-danger-soft",
        "psp-success-soft",
        "psp-brand-soft",
        "psp-info-soft",
        "psp-neutral-soft",
        "psp-canvas",
      ];
      for (const tint of tints)
        expect(tintDistance(tokens["psp-header"], tokens[tint]), tint).toBeGreaterThanOrEqual(2.5);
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

    it("tells the workspaces apart, and none from the brand blue of buttons and links", () => {
      const accents = [
        "psp-brand",
        ...Object.keys(tokens).filter((name) => name.startsWith("psp-workspace-")),
      ];
      for (const [i, a] of accents.entries())
        for (const b of accents.slice(i + 1))
          expect(tintDistance(tokens[a], tokens[b]), `${a} vs ${b}`).toBeGreaterThanOrEqual(7.5);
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
