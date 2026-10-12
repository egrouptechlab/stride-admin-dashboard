import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type {
  CaseDetail,
  CourtSessionView,
  LegalCaseView,
  MediationCaseView,
  MediationSessionView,
  VawgWorkspace,
} from "./model";
import {
  closeMediationAction,
  escalateMediationAction,
  listCasesAction,
  listMediationsAction,
  loadCaseDetailAction,
  loadCaseOptionsAction,
  loadMediationDetailAction,
  removeSessionAction,
  saveCourtSessionAction,
  saveMediationSessionAction,
} from "./actions";
import { CaseRegister } from "./components/case-register";
import { OpenCaseDialog } from "./components/case-dialogs";
import { MediationRegister } from "./components/mediation-register";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/features/pillars/actions", () => ({ createPillarDomainAction: vi.fn() }));
vi.mock("./actions", () => ({
  attachCaseFileAction: vi.fn(),
  closeLegalCaseAction: vi.fn(),
  closeMediationAction: vi.fn(),
  escalateMediationAction: vi.fn(),
  listCasesAction: vi.fn(),
  listMediationsAction: vi.fn(),
  loadCaseDetailAction: vi.fn(),
  loadCaseOptionsAction: vi.fn(),
  loadCounsellingOptionsAction: vi.fn(),
  loadMediationDetailAction: vi.fn(),
  loadMediationOptionsAction: vi.fn(),
  logCounsellingAction: vi.fn(),
  openMediationAction: vi.fn(),
  removeSessionAction: vi.fn(),
  saveCourtSessionAction: vi.fn(),
  saveMediationSessionAction: vi.fn(),
  updateCounsellingAction: vi.fn(),
  updateLegalCaseAction: vi.fn(),
  updateMediationAction: vi.fn(),
  viewCaseFileAction: vi.fn(),
}));
vi.mock("@/components/portal/data-actions", () => ({ auditedExportAction: vi.fn() }));

const ok = <T,>(data: T) => ({ success: true, message: "OK", data });
const page = <T,>(items: T[]) => ({
  items,
  page: 1,
  pageSize: 25,
  totalItems: items.length,
  totalPages: 1,
});

const mediationSession: MediationSessionView = {
  id: 31,
  number: 1,
  date: "2026-09-18",
  outcome: "adjourned",
  adjournmentReason: "Respondent did not attend",
  nextDate: "2026-10-16",
  venue: "Police gender desk",
  mediator: "Amina Wekesa",
  attendedBy: "Amina Wekesa",
  respondentPresent: false,
  notes: null,
};
const mediation: MediationCaseView = {
  id: 3,
  number: "CRW-MED-0003",
  survivor: "Aisha Mohamed",
  enrollmentId: 7,
  disputeType: "Divorce",
  caseTypeId: 7,
  opened: "2026-09-10",
  mediator: "Amina Wekesa",
  respondent: "Spouse",
  outcome: null,
  agreementTerms: null,
  closed: null,
  escalatedCase: null,
  sessionCount: 1,
  lastSessionDate: "2026-09-18",
  nextSessionDate: "2026-10-16",
  updated: null,
  sessions: [],
};
const resolved: MediationCaseView = {
  ...mediation,
  id: 2,
  number: "CRW-MED-0002",
  survivor: "Rehema Karisa",
  disputeType: "Custody & maintenance",
  outcome: "resolved",
  agreementTerms: "KES 6,000 monthly maintenance",
  closed: "2026-07-01",
  nextSessionDate: null,
};
const mediationWorkspace: Pick<VawgWorkspace, "mediations"> = {
  mediations: page([mediation, resolved]),
};
const canMediate = { edit: true, openCase: true, attach: true, download: true };

const courtSession = (
  number: number,
  date: string,
  type: CourtSessionView["type"],
  extra: Partial<CourtSessionView> = {}
): CourtSessionView => ({
  id: 100 + number,
  number,
  type,
  date,
  outcome: "held",
  adjournmentReason: null,
  nextDate: null,
  court: "Kibera Law Courts",
  presidingOfficer: null,
  attendedBy: null,
  accusedPresent: null,
  notes: null,
  ...extra,
});
const legalCase: LegalCaseView = {
  id: 1,
  number: "CRW-VAWG-0001",
  survivor: "Faith Njeri",
  participantId: 1,
  enrollmentId: 1,
  caseType: "IPV — physical",
  caseTypeId: 2,
  route: "Mediation/ADR first",
  courtStatus: "in_hearing",
  court: "Kibera Law Courts",
  assignedOfficer: "Cynthia Chelimo",
  nextCourtDate: "2026-10-03",
  courtFileNumber: null,
  obNumber: null,
  counsellor: null,
  advocate: null,
  mediationAttempted: true,
  mediationOutcome: "unresolved",
  opened: "2026-02-14",
  ruling: null,
  closed: null,
  requiresForms: false,
  status: "ACTIVE",
  statusDescription: null,
  outcomeNotes: null,
  created: null,
  updated: null,
  sessionCount: 2,
  adjournmentCount: 1,
  lastSessionDate: "2026-04-14",
  mediationCaseNumber: "CRW-MED-0001",
  counselling: [],
  courtSessions: [],
  mediationSessions: [],
  documents: [],
  missing: [],
};
const caseDetail: CaseDetail = {
  counselling: [{ number: 1, date: "2026-02-20", counsellor: null }],
  courtSessions: [
    courtSession(1, "2026-03-10", "plea", { nextDate: "2026-04-14" }),
    courtSession(2, "2026-04-14", "mention", {
      outcome: "adjourned",
      adjournmentReason: "Accused absent",
      nextDate: "2026-05-19",
    }),
  ],
  mediationSessions: [{ ...mediationSession, id: 40, date: "2026-01-27", outcome: "held" }],
  documents: [],
  missing: [],
};
const caseWorkspace: Pick<VawgWorkspace, "cases" | "counselling" | "currentUserId"> = {
  cases: page([legalCase]),
  counselling: null,
  currentUserId: null,
};
const canCase = { edit: true, attach: true, download: true, export: false, close: true };

beforeEach(() => {
  vi.mocked(listMediationsAction).mockResolvedValue(ok(mediationWorkspace.mediations) as never);
  vi.mocked(loadMediationDetailAction).mockResolvedValue(
    ok({ sessions: [mediationSession], documents: [] }) as never
  );
  vi.mocked(listCasesAction).mockResolvedValue(ok(caseWorkspace.cases) as never);
  vi.mocked(loadCaseDetailAction).mockResolvedValue(ok(caseDetail) as never);
  vi.mocked(loadCaseOptionsAction).mockResolvedValue(
    ok({
      survivors: [{ enrollmentId: 7, label: "Aisha Mohamed" }],
      caseTypes: [
        { id: 7, name: "Divorce", route: "mediation_adr_first" },
        { id: 6, name: "Sexual violence (rape/defilement)", route: "court_direct" },
      ],
    }) as never
  );
  for (const action of [
    saveCourtSessionAction,
    saveMediationSessionAction,
    closeMediationAction,
    escalateMediationAction,
    removeSessionAction,
  ])
    vi.mocked(action).mockResolvedValue({ success: true, message: "OK", resultCode: 200 } as never);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/** Opens a mediation's drawer and waits for its sessions. */
async function openMediation(can = canMediate, number = "CRW-MED-0003") {
  render(<MediationRegister workspace={mediationWorkspace} can={can} />);
  fireEvent.click(screen.getByRole("button", { name: `Open ${number}` }));
  const drawer = screen.getByRole("dialog");
  return drawer;
}

describe("mediation register", () => {
  it("lists each mediation with its dispute, sessions, next date and status", () => {
    render(<MediationRegister workspace={mediationWorkspace} can={canMediate} />);
    const table = screen.getByRole("table", { name: "Mediation register" });
    expect(within(table).getByText("CRW-MED-0003")).toBeInTheDocument();
    expect(within(table).getByText("Divorce")).toBeInTheDocument();
    expect(within(table).getByText("16 Oct 2026")).toBeInTheDocument();
    const statusColumn = within(table)
      .getAllByRole("columnheader")
      .findIndex((cell) => cell.textContent?.includes("Status"));
    const statusOf = (number: string) =>
      within(within(table).getByRole("row", { name: new RegExp(number) })).getAllByRole("cell")[
        statusColumn
      ];
    expect(statusOf("CRW-MED-0003")).toHaveTextContent("Open");
    expect(statusOf("CRW-MED-0002")).toHaveTextContent("Resolved");
    expect(listMediationsAction).not.toHaveBeenCalled();
  });

  it("filters open mediations through the API", async () => {
    render(<MediationRegister workspace={mediationWorkspace} can={canMediate} />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await waitFor(() =>
      expect(listMediationsAction).toHaveBeenLastCalledWith(
        expect.objectContaining({ filters: { mediation_status: "open" } })
      )
    );
  });

  it("shows sessions with the adjournment reason and the agreement once resolved", async () => {
    const drawer = await openMediation();
    fireEvent.click(within(drawer).getByRole("tab", { name: "Sessions (1)" }));
    const card = await within(drawer).findByRole("article", { name: "Session 1" });
    expect(card).toHaveTextContent("Adjourned — Respondent did not attend");
    expect(card).toHaveTextContent("Respondent absent");
    cleanup();
    const closed = await openMediation(canMediate, "CRW-MED-0002");
    expect(closed).toHaveTextContent("KES 6,000 monthly maintenance");
    expect(within(closed).getByRole("button", { name: "Log session" })).toBeDisabled();
    expect(within(closed).getByRole("button", { name: "Escalate to court" })).toBeDisabled();
  });

  it("logs a session, asking for the reason only when it was adjourned", async () => {
    const drawer = await openMediation();
    fireEvent.click(within(drawer).getByRole("button", { name: "Log session" }));
    const dialog = await screen.findByRole("dialog", { name: "Log mediation session" });
    expect(within(dialog).queryByLabelText("Reason for adjournment")).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Mediator")).toHaveValue("Amina Wekesa");
    fireEvent.change(within(dialog).getByLabelText("Outcome"), {
      target: { value: "adjourned" },
    });
    fireEvent.change(within(dialog).getByLabelText("Reason for adjournment"), {
      target: { value: "Respondent unwell" },
    });
    fireEvent.change(within(dialog).getByLabelText("Respondent present"), {
      target: { value: "no" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Log session" }));
    await waitFor(() =>
      expect(saveMediationSessionAction).toHaveBeenCalledWith(
        expect.objectContaining({
          mediationId: 3,
          outcome: "adjourned",
          adjournmentReason: "Respondent unwell",
          respondentPresent: false,
        })
      )
    );
  });

  it("asks for the agreement when closing a mediation as resolved", async () => {
    const drawer = await openMediation();
    fireEvent.click(within(drawer).getByRole("button", { name: "Close mediation" }));
    const dialog = await screen.findByRole("dialog", { name: "Close mediation" });
    expect(within(dialog).getByLabelText("Agreement reached")).toBeRequired();
    fireEvent.change(within(dialog).getByLabelText("Outcome"), {
      target: { value: "withdrawn" },
    });
    expect(within(dialog).queryByLabelText("Agreement reached")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close mediation" }));
    await waitFor(() =>
      expect(closeMediationAction).toHaveBeenCalledWith(
        expect.objectContaining({ mediationId: 3, outcome: "withdrawn" })
      )
    );
  });

  it("escalates to court for the same survivor", async () => {
    const drawer = await openMediation();
    fireEvent.click(within(drawer).getByRole("button", { name: "Escalate to court" }));
    const dialog = await screen.findByRole("dialog", { name: "Escalate to court" });
    await within(dialog).findByRole("option", { name: "Divorce" });
    expect(dialog).toHaveTextContent("Survivor: Aisha Mohamed");
    expect(within(dialog).queryByRole("note")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Escalate to court" }));
    await waitFor(() =>
      expect(escalateMediationAction).toHaveBeenCalledWith(
        expect.objectContaining({ mediationId: 3, enrollmentId: 7, caseTypeId: 7 })
      )
    );
  });

  it("removes a session only after confirming", async () => {
    const drawer = await openMediation();
    fireEvent.click(within(drawer).getByRole("tab", { name: "Sessions (1)" }));
    fireEvent.click(await within(drawer).findByRole("button", { name: "Remove session 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove mediation session 1?" });
    expect(removeSessionAction).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove session" }));
    await waitFor(() =>
      expect(removeSessionAction).toHaveBeenCalledWith({ kind: "mediation", sessionId: 31 })
    );
  });

  it("locks every change without mediation permission", async () => {
    const drawer = await openMediation({ ...canMediate, edit: false });
    for (const name of ["Edit", "Log session", "Close mediation", "Escalate to court"])
      expect(within(drawer).getByRole("button", { name })).toBeDisabled();
  });
});

describe("legal case court sessions", () => {
  async function openCase() {
    render(<CaseRegister workspace={caseWorkspace} can={canCase} />);
    fireEvent.click(screen.getByRole("button", { name: "Open CRW-VAWG-0001" }));
    const drawer = screen.getByRole("dialog");
    await within(drawer).findByRole("tab", { name: "Sessions (2)" });
    return drawer;
  }

  it("lists court sessions newest first, with mediation before court", async () => {
    const drawer = await openCase();
    expect(drawer).toHaveTextContent("Escalated from mediation");
    fireEvent.click(within(drawer).getByRole("tab", { name: "Sessions (2)" }));
    const cards = within(drawer).getAllByRole("article");
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Session 2 · Mention",
      "Session 1 · Plea",
      "Mediation session 1",
    ]);
    expect(cards[0]).toHaveTextContent("Adjourned — Accused absent · next 19 May 2026");
  });

  it("merges the case's history by date in the activity timeline", async () => {
    const drawer = await openCase();
    fireEvent.click(within(drawer).getByRole("tab", { name: "Activity" }));
    const text = within(drawer).getByRole("tabpanel").textContent ?? "";
    const order = [
      "Session 2 · Mention",
      "Session 1 · Plea",
      "Counselling session 1",
      "Case opened",
      "Mediation session 1",
    ].map((label) => text.indexOf(label));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("logs a court session; judgment can only be delivered by a judgment", async () => {
    const drawer = await openCase();
    fireEvent.click(within(drawer).getByRole("button", { name: "Log court session" }));
    const dialog = await screen.findByRole("dialog", { name: "Log court session" });
    expect(within(dialog).getByLabelText("Court")).toHaveValue("Kibera Law Courts");
    const outcome = within(dialog).getByLabelText("Outcome");
    expect(within(outcome).queryByRole("option", { name: "Judgment delivered" })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("Session type"), {
      target: { value: "judgment" },
    });
    fireEvent.change(within(dialog).getByLabelText("Outcome"), {
      target: { value: "judgment_delivered" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Log session" }));
    await waitFor(() =>
      expect(saveCourtSessionAction).toHaveBeenCalledWith(
        expect.objectContaining({
          caseId: 1,
          sessionType: "judgment",
          outcome: "judgment_delivered",
        })
      )
    );
  });

  it("closes cases only with the close permission", async () => {
    render(<CaseRegister workspace={caseWorkspace} can={{ ...canCase, close: false }} />);
    fireEvent.click(screen.getByRole("button", { name: "Open CRW-VAWG-0001" }));
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Close case" })
    ).toBeDisabled();
  });
});

describe("open legal case dialog", () => {
  it("suggests mediation for a case type that usually starts with it", async () => {
    const suggest = vi.fn();
    render(<OpenCaseDialog open onClose={vi.fn()} onDone={vi.fn()} onSuggestMediation={suggest} />);
    const dialog = await screen.findByRole("dialog", { name: "Open legal case" });
    await within(dialog).findByRole("option", { name: "Divorce" });
    expect(within(dialog).getByRole("note")).toHaveTextContent(
      "This case type usually starts with mediation"
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Open mediation instead" }));
    expect(suggest).toHaveBeenCalledWith({ enrollmentId: undefined, caseTypeId: 7 });
    fireEvent.change(within(dialog).getByLabelText("Case type"), { target: { value: "6" } });
    expect(within(dialog).queryByRole("note")).not.toBeInTheDocument();
  });
});
