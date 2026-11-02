import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/pillars/srhr",
  useSearchParams: () => new URLSearchParams(),
  redirect: vi.fn(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { revokeCodes } from "@/test/mock-grants";
import { vawgApi } from "@/features/vawg/api";
import { sessionsApi } from "@/features/sessions/api";
import { trainingApi } from "@/features/training/api";
import PillarDashboardPage from "./page";
import CasesPage from "./cases/page";
import CounsellingPage from "./counselling/page";
import MediationPage from "./mediation/page";
import SessionsPage from "./sessions/page";
import TraineesPage from "./trainees/page";
import BeneficiariesPage from "./beneficiaries/page";
import EnrolmentsPage from "./beneficiaries/enrolments/page";
import GrantsPage from "./grants/page";
import ProjectsPage from "./projects/page";
import ReferralsPage from "./referrals/page";

type PillarPage = (props: {
  params: Promise<{ pillar: string }>;
  searchParams?: Promise<{ period?: string }>;
}) => Promise<React.ReactNode>;

const render = async (Page: PillarPage, pillar: string, period?: string) =>
  renderToStaticMarkup(
    await Page({
      params: Promise.resolve({ pillar }),
      searchParams: Promise.resolve(period ? { period } : {}),
    })
  );
const dashboard = (pillar: string) => render(PillarDashboardPage, pillar);

beforeEach(() => {
  vi.restoreAllMocks();
  resetMockStore();
  cookieStore.get.mockReset();
  cookieStore.get.mockReturnValue({ value: issueMockToken(1) });
});

describe("pillar dashboard", () => {
  it("shows VAWG's headline cards and no registers", async () => {
    const html = await dashboard("vawg");
    expect(html).toContain("Survivors supported");
    expect(html).toContain("Open legal cases");
    expect(html).toContain("Open mediations");
    expect(html).not.toContain("Active records");
    expect(html).not.toContain("Legal case register");
    expect(html).not.toContain("Mediation register");
  });

  it("keeps the generic counts for pillars without their own cards", async () => {
    const html = await dashboard("wee");
    expect(html).toContain("Programme records");
    expect(html).not.toContain("Open legal case");
  });

  it("shows SRHR's session cards and curriculum progress", async () => {
    const html = await dashboard("srhr");
    for (const text of ["Sessions held", "People reached", "Topics covered"])
      expect(html).toContain(text);
    expect(html).not.toContain("Session register");
  });

  it("shows Skilling's trainee cards", async () => {
    const html = await dashboard("skilling");
    for (const text of ["Trainees enrolled", "Completion rate", "In work"])
      expect(html).toContain(text);
    expect(html).not.toContain("Trainee register");
  });

  it("links its submissions preview to the pillar's own submissions page", async () => {
    expect(await dashboard("vawg")).toContain('href="/pillars/vawg/submissions"');
  });

  it("shows the no-access state to a user outside the pillar", async () => {
    cookieStore.get.mockReturnValue({ value: issueMockToken(3) });
    const html = await dashboard("vawg");
    expect(html).toContain("You do not have access to this pillar.");
    expect(html).toContain('href="/pillars"');
    expect(html).not.toContain("Survivors supported");
  });

  it.each(["vawg", "wee", "srhr", "skilling", "wros"])(
    "keeps the %s heading row free of buttons",
    async (pillar) => {
      const html = await dashboard(pillar);
      const start = html.indexOf("data-page-heading");
      if (start < 0) return;
      const end = html.indexOf("</h1>", start);
      const heading = html.slice(start, html.indexOf("</div>", end) + 6);
      expect(heading).not.toContain("<button");
    }
  );

  it("has no Leadership page while the pillar is hidden", async () => {
    await expect(dashboard("leadership")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("VAWG case work pages", () => {
  it("lists legal cases with the case actions in the register's toolbar", async () => {
    const html = await render(CasesPage, "vawg");
    expect(html).toContain("Legal case register");
    expect(html.lastIndexOf("Open legal case")).toBeGreaterThan(
      html.indexOf("Legal case register")
    );
    expect(html).not.toContain("Counselling register");
    expect(html).not.toContain("Mediation register");
  });

  it("gives counselling its own page with the log button", async () => {
    const html = await render(CounsellingPage, "vawg");
    expect(html).toContain("Counselling register");
    expect(html).toContain("Log counselling session");
    expect(html).toContain("Cynthia Chelimo");
    expect(html).not.toContain("Legal case register");
  });

  it("explains the counselling page to VAWG staff without record access", async () => {
    // Lilian Otieno (user 5) leads VAWG; counselling shares VAWG's RECORD_READ with cases.
    revokeCodes(5, ["RECORD_READ"]);
    cookieStore.get.mockReturnValue({ value: issueMockToken(5) });
    const html = await render(CounsellingPage, "vawg");
    expect(html).toContain("Your role doesn&#x27;t include counselling in VAWG");
    expect(html).not.toContain("Log counselling");
  });

  it("gives mediation its own page with Open mediation", async () => {
    const html = await render(MediationPage, "vawg");
    expect(html).toContain("Mediation register");
    expect(html).toContain("Open mediation");
  });

  it("keeps the page and shows a banner when the workspace fails to load", async () => {
    vi.spyOn(vawgApi, "workspace").mockRejectedValue(new Error("timeout"));
    const html = await render(CasesPage, "vawg");
    expect(html).toContain("could not be loaded");
    expect(html).not.toContain("Legal case register");
  });

  it("is not found in other pillars", async () => {
    await expect(render(CasesPage, "wee")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("session and trainee pages", () => {
  it("composes the SRHR session register with Log session in its toolbar", async () => {
    const html = await render(SessionsPage, "srhr");
    expect(html).toContain("Session register");
    expect(html).toContain("Faith Kimani");
    expect(html.lastIndexOf("Log session")).toBeGreaterThan(html.indexOf("Session register"));
    expect(html).not.toContain("Activity type ID");
  });

  it("treats an invalid period as this quarter", async () => {
    const spy = vi.spyOn(sessionsApi, "workspace");
    await render(SessionsPage, "srhr", "decade");
    expect(spy).toHaveBeenCalledWith(
      "srhr",
      "quarter",
      expect.objectContaining({ coverage: expect.any(Array) }),
      { id: 1, name: expect.any(String) }
    );
  });

  it("shows a banner, never the raw-ID form, when sessions fail to load", async () => {
    vi.spyOn(sessionsApi, "workspace").mockRejectedValue(new Error("timeout"));
    const html = await render(SessionsPage, "srhr");
    expect(html).toContain("could not be loaded");
    expect(html).not.toContain("Session register");
    expect(html).not.toContain("Activity type ID");
  });

  it("gives Skilling both a trainee page and a sessions page", async () => {
    const trainees = await render(TraineesPage, "skilling");
    for (const text of [
      "Trainee register",
      "Tailoring &amp; design",
      "Mathare Skills Centre",
      "Application filed",
      "Enrol trainee",
    ])
      expect(trainees).toContain(text);
    expect(trainees).not.toContain("Centre #");
    expect(await render(SessionsPage, "skilling")).toContain("Workplace conduct");
  });

  it("keeps the trainee page and shows a banner when trainees fail to load", async () => {
    vi.spyOn(trainingApi, "workspace").mockRejectedValue(new Error("timeout"));
    const html = await render(TraineesPage, "skilling");
    expect(html).toContain("The trainee register could not be loaded");
    expect(html).not.toContain("Enrollment ID");
  });

  it("has no sessions page for VAWG", async () => {
    await expect(render(SessionsPage, "vawg")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("programme pages", () => {
  it("lists the pillar's beneficiaries in the registry, with no pillar chips", async () => {
    const html = await render(BeneficiariesPage, "srhr");
    expect(html).toContain("Beneficiaries");
    expect(html).toContain("Everyone enrolled in SRHR");
    expect(html).not.toContain('aria-label="Pillar filter"');
  });

  it("opens the beneficiary registry to a role without the pillar dashboard", async () => {
    // Mercy Chebet (user 12): SRHR community volunteer, participants and sessions only.
    cookieStore.get.mockReturnValue({ value: issueMockToken(12) });
    expect(await render(BeneficiariesPage, "srhr")).toContain("Everyone enrolled in SRHR");
    expect(await render(PillarDashboardPage, "srhr")).toContain(
      "You do not have access to this pillar."
    );
  });

  it("keeps enrolment records, with Add record, on their own page", async () => {
    const html = await render(EnrolmentsPage, "srhr");
    expect(html).toContain("Enrolment records");
    expect(html).toContain("SRHR programme records");
    expect(html).toContain("Add SRHR record");
  });

  it("has no beneficiary registry for WROs, whose enrolments are organisations", async () => {
    await expect(render(BeneficiariesPage, "wros")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await render(EnrolmentsPage, "wros")).toContain("Enrolments");
  });

  it("pins WEE's grant applications to WEE, opening them under the pillar", async () => {
    const html = await render(GrantsPage, "wee");
    expect(html).toContain("Grant applications");
    expect(html).toContain("Applications queue");
    // The pillar filter is fixed, so it is not offered.
    expect(html).not.toContain('aria-label="Pillar"');
    expect(html).not.toContain("New application");
  });

  it("pins projects to the pillar and offers no pillar filter", async () => {
    const html = await render(ProjectsPage, "wee");
    expect(html).toContain("Projects");
    expect(html).not.toContain('aria-label="Pillar filter"');
  });

  it("pins the referral queue to the pillar", async () => {
    const html = await render(ReferralsPage, "vawg");
    expect(html).toContain("Referrals");
    expect(html).not.toContain('aria-label="Pillar"');
  });
});
