import { describe, expect, it } from "vitest";
import {
  canOpenAdministration,
  canOpenOverview,
  landingPath,
  pillarWorkspaces,
} from "./workspaces";
import { navigationContext, pillarSegments } from "./navigation";

const grant = (permissionCode: string, pillarId: number | null) => ({ permissionCode, pillarId });

describe("pillar workspaces", () => {
  it("lists every shown pillar, opening only those the grants cover", () => {
    const pillars = pillarWorkspaces([grant("DASHBOARD_VIEW", 1), grant("CASE_VIEW", 2)]);
    expect(pillars.map((pillar) => pillar.look.slug)).toEqual([
      "vawg",
      "wee",
      "srhr",
      "skilling",
      "wros",
    ]);
    expect(pillars.filter((pillar) => pillar.enabled).map((pillar) => pillar.href)).toEqual([
      "/pillars/vawg",
    ]);
  });

  it("opens every pillar for a platform-wide grant", () => {
    expect(pillarWorkspaces([grant("DASHBOARD_VIEW", null)]).every((p) => p.enabled)).toBe(true);
  });

  it("offers the overview once the user sees more than one pillar", () => {
    expect(canOpenOverview([grant("DASHBOARD_VIEW", 1)])).toBe(false);
    expect(canOpenOverview([grant("DASHBOARD_VIEW", 1), grant("DASHBOARD_VIEW", 3)])).toBe(true);
    expect(canOpenOverview([grant("DASHBOARD_VIEW", null)])).toBe(true);
  });

  it("opens Administration for platform-wide admin grants or a scoped pipeline grant", () => {
    expect(canOpenAdministration([grant("USER_MANAGE", null)])).toBe(true);
    expect(canOpenAdministration([grant("USER_MANAGE", 2)])).toBe(false);
    expect(canOpenAdministration([grant("PILLAR_CONFIG_MANAGE", 2)])).toBe(true);
    expect(canOpenAdministration([grant("DASHBOARD_VIEW", null)])).toBe(false);
  });
});

describe("roles without the pillar dashboard", () => {
  // A community volunteer: participants and sessions in SRHR, no dashboard there.
  const volunteer = [
    grant("PARTICIPANT_VIEW", 3),
    grant("ACTIVITY_SESSION_VIEW", 3),
    grant("ACTIVITY_SESSION_LOG", 3),
  ];

  it("opens the pillar at the first page their role can use", () => {
    const srhr = pillarWorkspaces(volunteer).find((pillar) => pillar.look.slug === "srhr")!;
    expect(srhr).toMatchObject({ enabled: true, href: "/pillars/srhr/beneficiaries" });
    expect(landingPath(volunteer)).toBe("/pillars/srhr/beneficiaries");
  });

  it("keeps a pillar locked when no page of it opens", () => {
    expect(pillarWorkspaces([grant("CASE_VIEW", 1)])[0].enabled).toBe(false);
  });
});

describe("landing after sign-in", () => {
  it("skips the picker when there is only one workspace to open", () => {
    expect(landingPath([grant("DASHBOARD_VIEW", 3)])).toBe("/pillars/srhr");
    expect(landingPath([grant("USER_MANAGE", null)])).toBe("/admin");
  });

  it("shows the picker when there is a choice, or nothing to open", () => {
    expect(landingPath([grant("DASHBOARD_VIEW", 3), grant("USER_MANAGE", null)])).toBe("/pillars");
    expect(landingPath([grant("DASHBOARD_VIEW", null)])).toBe("/pillars");
    expect(landingPath([])).toBe("/pillars");
  });
});

describe("navigation context", () => {
  it("reads the workspace from the URL", () => {
    expect(navigationContext("/pillars")).toEqual({ kind: "picker" });
    expect(navigationContext("/pillars/vawg/cases")).toMatchObject({
      kind: "pillar",
      pillar: { slug: "vawg" },
    });
    expect(navigationContext("/admin/users")).toEqual({ kind: "admin" });
    expect(navigationContext("/audit")).toEqual({ kind: "admin" });
    expect(navigationContext("/dashboard")).toEqual({ kind: "overview" });
    expect(navigationContext("/pillars/unknown")).toEqual({ kind: "overview" });
  });
});

it("has a page for every pillar menu link", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  const root = join(process.cwd(), "src/app/(portal)/pillars/[pillar]");
  for (const segment of pillarSegments) {
    const page = join(root, segment, "page.tsx");
    expect(statSync(page, { throwIfNoEntry: false })?.isFile(), page).toBe(true);
  }
  expect(readdirSync(root)).toContain("page.tsx");
});
