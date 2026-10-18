import { vi, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PillarOverview } from "./components";
import type { PillarView } from "./api";
// Grant rows navigate to their sign-off page with the app router.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("./actions", () => ({
  listPillarRecordsAction: vi.fn(),
  listPillarDomainAction: vi.fn(),
  updatePillarRecordAction: vi.fn(),
  createPillarRecordAction: vi.fn(),
  createPillarDomainAction: vi.fn(),
}));

describe("pillar screen", () => {
  it("explains a pillar with no configured pipeline", () => {
    const pillar: PillarView = {
      id: 4,
      code: "leadership",
      name: "Leadership",
      fullName: "Leadership",
      leadUserId: null,
      color: "#6E6459",
      tint: "#EFEAE4",
      target: 0,
      records: [],
      stages: [],
      hasPipeline: false,
      recordCount: 0,
      activeCount: 0,
      pipelineStages: [],
      projects: [],
      cards: { vawg: null, sessions: null, curriculum: null, trainees: null },
    };
    const html = renderToStaticMarkup(<PillarOverview pillar={pillar} />);
    expect(html).toContain("Leadership");
    expect(html).toContain("No pipeline configured");
    expect(html).toContain("Programme records");
    expect(html).toContain("No target set");
    // No pillar tabs: the sidebar names the pillar and switches it.
    expect(html).not.toContain('aria-label="Pillar navigation"');
    expect(html).not.toContain("designer programme target");
  });
  it("shows mobile submissions in a pillar preview", () => {
    const pillar: PillarView = {
      id: 1,
      code: "vawg",
      name: "VAWG",
      fullName: "Violence Against Women & Girls",
      leadUserId: 5,
      color: "#B4552E",
      tint: "#FBEDE5",
      target: 450,
      records: [],
      stages: ["Intake"],
      hasPipeline: true,
      recordCount: 0,
      activeCount: 0,
      pipelineStages: [],
      projects: [],
      cards: { vawg: null, sessions: null, curriculum: null, trainees: null },
    };
    const html = renderToStaticMarkup(
      <PillarOverview
        pillar={pillar}

        submissions={[
          {
            id: 1,
            title: "Court attendance",
            type: "Case update",
            pillarId: 1,
            pillar: "VAWG",
            captured: "2026-09-27",
            source: "mobile",
            status: "Pending review",
            flag: null,
          },
        ]}
      />
    );
    expect(html).toContain("Field submissions");
    expect(html).toContain("Court attendance");
  });
  it("does not link to submissions without the viewing grant", () => {
    const pillar: PillarView = {
      id: 1,
      code: "vawg",
      name: "VAWG",
      fullName: "Violence Against Women & Girls",
      leadUserId: 5,
      color: "#B4552E",
      tint: "#FBEDE5",
      target: 450,
      records: [],
      stages: ["Intake"],
      hasPipeline: true,
      recordCount: 0,
      activeCount: 0,
      pipelineStages: [],
      projects: [],
      cards: { vawg: null, sessions: null, curriculum: null, trainees: null },
    };
    expect(
      renderToStaticMarkup(<PillarOverview pillar={pillar} canViewSubmissions={false} />)
    ).not.toContain('href="/field-submissions"');
  });
  it("links View all to the pillar's own submissions page", () => {
    const pillar: PillarView = {
      id: 1,
      code: "vawg",
      name: "VAWG",
      fullName: "Violence Against Women & Girls",
      leadUserId: 5,
      color: "#B4552E",
      tint: "#FBEDE5",
      target: 450,
      records: [],
      stages: ["Intake"],
      hasPipeline: true,
      recordCount: 0,
      activeCount: 0,
      pipelineStages: [],
      projects: [],
      cards: { vawg: null, sessions: null, curriculum: null, trainees: null },
    };
    expect(
      renderToStaticMarkup(
        <PillarOverview pillar={pillar} submissionsHref="/pillars/vawg/submissions" />
      )
    ).toContain('href="/pillars/vawg/submissions"');
  });
  it("shows the pipeline as a progression funnel, with no heading block and no registers", () => {
    const pillar: PillarView = {
      id: 2,
      code: "wee",
      name: "WEE",
      fullName: "Women's Economic Empowerment",
      leadUserId: 3,
      color: "#D9772B",
      tint: "#FDF1DE",
      target: 300,
      records: [],
      stages: [],
      hasPipeline: true,
      recordCount: 0,
      activeCount: 0,
      pipelineStages: [],
      projects: [],
      cards: { vawg: null, sessions: null, curriculum: null, trainees: null },
      stageCounts: [
        { name: "Intake", count: 40 },
        { name: "Training", count: 30 },
        { name: "Graduation", count: 10 },
      ],
    };
    const html = renderToStaticMarkup(
      <PillarOverview
        heading={{ title: pillar.fullName, section: "Pillars", description: "WEE pillar" }}
        pillar={pillar}
      />
    );
    expect(html).toContain("WEE pipeline");
    expect(html).toContain("Participant progression this year");
    expect(html).toContain("Training");
    expect(html).toContain("75%");
    // The title lives in the portal header; the page keeps it only as a screen-reader heading.
    expect(html).toContain('<h1 class="sr-only">Women&#x27;s Economic Empowerment</h1>');
    expect(html).toContain("Home");
    expect(html).toContain("Pillars");
    expect(html).not.toContain("WEE pillar");
    // The registers have pages of their own in the pillar's menu.
    expect(html).not.toContain("programme records");
    expect(html).not.toContain("<table");
  });
});
