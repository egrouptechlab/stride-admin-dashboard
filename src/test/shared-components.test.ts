import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// One component per pattern (design-system.md): a tile, a panel and a static table each look the
// same on every screen because there is only one of each.

const src = join(process.cwd(), "src");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}
const matching = (pattern: RegExp, except: string[] = []) =>
  sources(src)
    .map((file) => relative(src, file))
    .filter((file) => !except.includes(file))
    .filter((file) => pattern.test(readFileSync(join(src, file), "utf8")));

describe("shared components", () => {
  it("has one figure tile: StatTile shades every tile", () => {
    expect(existsSync(join(src, "components/ui/stat-tile.tsx"))).toBe(true);
    expect(matching(/STAT_TONES\[/, ["components/ui/stat-tile.tsx"])).toEqual([]);
  });

  it("has no unused tile or period components left beside it", () => {
    expect(existsSync(join(src, "components/ui/metric-card.tsx"))).toBe(false);
    expect(existsSync(join(src, "components/portal/dashboard-range.tsx"))).toBe(false);
  });

  it("has one titled panel: no screen defines its own", () => {
    expect(existsSync(join(src, "components/ui/panel.tsx"))).toBe(true);
    expect(matching(/function (?:Section|Panel)\(/, ["components/ui/panel.tsx"])).toEqual([]);
  });

  it("styles static tables like DataTable, from the shared table styles", () => {
    expect(matching(/<thead\s+className="/, ["components/data-table/data-table.tsx"])).toEqual([]);
    expect(matching(/const cell = "/)).toEqual([]);
  });
});
