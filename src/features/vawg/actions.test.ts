import { createElement } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { revokeCodes } from "@/test/mock-grants";
import {
  closeLegalCaseAction,
  closeMediationAction,
  escalateMediationAction,
  openMediationAction,
  removeSessionAction,
  saveCourtSessionAction,
  saveMediationSessionAction,
  updateLegalCaseAction,
} from "./actions";
import { EditCaseDialog } from "./components/case-dialogs";
import type { LegalCaseView } from "./model";

const editableCase = {
  caseId: 1,
  caseTypeId: 2,
  court: "Kibera Law Courts",
  courtFileNumber: "CR 2210/26",
  obNumber: "OB/44/2026",
  assignedOfficer: "Cynthia Chelimo",
  counsellor: "Mary Achola",
};

beforeEach(() => {
  resetMockStore();
  cookieStore.get.mockReset();
  cookieStore.get.mockReturnValue({ value: issueMockToken(1) });
});
afterEach(cleanup);

describe("VAWG case actions", () => {
  it("updates the editable court fields", async () => {
    const result = await updateLegalCaseAction(editableCase);
    expect(result.success).toBe(true);
    expect(getMockStore().legal_case[0]).toMatchObject({
      case_type_id: 2,
      court_name: "Kibera Law Courts",
      court_file_number: "CR 2210/26",
      ob_number: "OB/44/2026",
      assigned_officer: "Cynthia Chelimo",
      counsellor: "Mary Achola",
    });
  });

  it("forbids a scoped user from updating a case outside their pillar", async () => {
    cookieStore.get.mockReturnValue({ value: issueMockToken(3) });
    const original = { ...getMockStore().legal_case[0] };
    const result = await updateLegalCaseAction(editableCase);
    expect(result.resultCode).toBe(403);
    expect(getMockStore().legal_case[0]).toEqual(original);
  });

  it("trims editable text and clears empty optional fields", async () => {
    const result = await updateLegalCaseAction({
      ...editableCase,
      court: "  Kibera Law Courts  ",
      courtFileNumber: "  ",
      assignedOfficer: null,
      counsellor: "",
    });
    expect(result.success).toBe(true);
    expect(getMockStore().legal_case[0]).toMatchObject({
      court_name: "Kibera Law Courts",
      court_file_number: null,
      assigned_officer: null,
      counsellor: null,
    });
    // The next court date follows the court sessions, not this form.
    expect(getMockStore().legal_case[0].next_court_date).toBe("2026-10-03");
  });

  it("preserves the stored OB number when the edit field is blank", async () => {
    const result = await updateLegalCaseAction({ ...editableCase, obNumber: "" });
    expect(result.success).toBe(true);
    expect(getMockStore().legal_case[0].ob_number).toBe("OB/44/2026");
  });

  it("rejects a masked OB token without changing the stored number", async () => {
    const original = { ...getMockStore().legal_case[0] };
    const result = await updateLegalCaseAction({ ...editableCase, obNumber: "••••2026" });
    expect(result.resultCode).toBe(422);
    expect(getMockStore().legal_case[0]).toEqual(original);
  });

  it("ignores a court date sent with the case details", async () => {
    const result = await updateLegalCaseAction({ ...editableCase, nextCourtDate: "2027-01-01" });
    expect(result.success).toBe(true);
    expect(getMockStore().legal_case[0].next_court_date).toBe("2026-10-03");
  });
});

it("shows the editable case fields with current court details", async () => {
  const legalCase = {
    id: 1,
    number: "CRW-VAWG-0001",
    survivor: "F. N.",
    caseType: "IPV",
    caseTypeId: 2,
    court: "Kibera Law Courts",
    courtFileNumber: "CR 2210/26",
    obNumber: "••••2026",
    assignedOfficer: "Cynthia Chelimo",
    counsellor: "Mary Achola",
    nextCourtDate: "2026-10-03",
  } as LegalCaseView;
  render(
    createElement(EditCaseDialog, {
      legalCase,
      onClose: vi.fn(),
      onDone: vi.fn(),
    })
  );
  // The case types load when the dialog opens.
  await screen.findAllByRole("option", { name: getMockStore().case_type[0].name });
  expect(screen.getByRole("dialog", { name: "Edit legal case" })).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Case type" })).toHaveValue("2");
  expect(screen.getByRole("textbox", { name: "Court" })).toHaveValue("Kibera Law Courts");
  expect(screen.getByRole("textbox", { name: "Court file number" })).toHaveValue("CR 2210/26");
  expect(screen.getByRole("textbox", { name: "OB number" })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Assigned officer" })).toHaveValue("Cynthia Chelimo");
  expect(screen.getByRole("textbox", { name: "Counsellor" })).toHaveValue("Mary Achola");
  // The court status and next date follow the logged sessions, so they are not edited here.
  expect(screen.queryByLabelText("Next court date")).not.toBeInTheDocument();
});

it("selects the case type by ID when labels are duplicated", async () => {
  const store = getMockStore();
  const twin = { ...store.case_type[0], id: 900 };
  store.case_type.push(twin);
  const legalCase = {
    id: 1,
    number: "CRW-VAWG-0001",
    survivor: "F. N.",
    caseType: twin.name,
    caseTypeId: 900,
  } as LegalCaseView;
  render(
    createElement(EditCaseDialog, {
      legalCase,
      onClose: vi.fn(),
      onDone: vi.fn(),
    })
  );
  await waitFor(() => expect(screen.getAllByRole("option", { name: twin.name })).toHaveLength(2));
  expect(screen.getByRole("combobox", { name: "Case type" })).toHaveValue("900");
});

describe("VAWG session and mediation actions", () => {
  const hearing = {
    caseId: 2,
    sessionType: "hearing",
    sessionDate: "2026-09-30",
    outcome: "held",
    adjournmentReason: "",
    nextSessionDate: "2026-11-24",
    court: "Milimani Law Courts",
    presidingOfficer: "",
    attendedBy: "Cynthia Chelimo",
    accusedPresent: true,
    notes: "",
  };

  it("logs a court session, which moves the case's status and next date", async () => {
    const result = await saveCourtSessionAction(hearing);
    expect(result.success).toBe(true);
    expect(getMockStore().court_session.at(-1)).toMatchObject({
      legal_case_id: 2,
      court_name: "Milimani Law Courts",
      presiding_officer: null,
      accused_present: true,
    });
    expect(getMockStore().legal_case[1]).toMatchObject({
      court_status: "in_hearing",
      next_court_date: "2026-11-24",
    });
    const sessionId = getMockStore().court_session.at(-1)!.id;
    expect((await removeSessionAction({ kind: "court", sessionId })).success).toBe(true);
    expect(getMockStore().legal_case[1].court_status).toBe("mention");
  });

  it("refuses a session dated in the future and shows the API's rule messages", async () => {
    expect(await saveCourtSessionAction({ ...hearing, sessionDate: "2999-01-01" })).toMatchObject({
      resultCode: 422,
      message: "A session cannot be logged for a future date",
    });
    expect(
      await saveCourtSessionAction({ ...hearing, outcome: "adjourned", adjournmentReason: "" })
    ).toMatchObject({ resultCode: 422, message: "An adjourned session needs a reason" });
  });

  it("closes a case only for users with VAWG record-write rights", async () => {
    // Lilian Otieno (user 5) leads VAWG; without RECORD_WRITE she cannot close cases.
    revokeCodes(5, ["RECORD_WRITE"]);
    cookieStore.get.mockReturnValue({ value: issueMockToken(5) });
    expect(await closeLegalCaseAction({ caseId: 2, closedDate: "2026-10-01" })).toMatchObject({
      resultCode: 403,
    });
    cookieStore.get.mockReturnValue({ value: issueMockToken(1) });
    expect((await closeLegalCaseAction({ caseId: 2, closedDate: "2026-10-01" })).success).toBe(
      true
    );
    expect(getMockStore().legal_case[1]).toMatchObject({ court_status: "closed" });
  });

  it("opens, logs and escalates a mediation, refusing users without the rights", async () => {
    const opened = await openMediationAction({
      enrollmentId: 9,
      caseTypeId: 1,
      openedDate: "2026-09-01",
      mediator: "Chief J. Mutua",
      respondent: "",
    });
    expect(opened.success).toBe(true);
    const mediationId = getMockStore().mediation_case.at(-1)!.id;
    expect(
      (
        await saveMediationSessionAction({
          mediationId,
          sessionDate: "2026-09-08",
          outcome: "held",
          adjournmentReason: "",
          nextSessionDate: "",
          venue: "CREAW office",
          mediator: "",
          attendedBy: "",
          respondentPresent: null,
          notes: "",
        })
      ).success
    ).toBe(true);
    // Data entry staff (Faith Kamau, user 11) may not escalate it.
    cookieStore.get.mockReturnValue({ value: issueMockToken(11) });
    expect(
      await escalateMediationAction({
        mediationId,
        enrollmentId: 9,
        caseTypeId: 1,
        openedDate: "2026-09-20",
      })
    ).toMatchObject({ resultCode: 403 });
    cookieStore.get.mockReturnValue({ value: issueMockToken(1) });
    expect(
      (
        await escalateMediationAction({
          mediationId,
          enrollmentId: 9,
          caseTypeId: 1,
          openedDate: "2026-09-20",
        })
      ).success
    ).toBe(true);
    expect(getMockStore().mediation_case.at(-1)).toMatchObject({
      outcome: "escalated",
      escalated_to_legal_case_id: getMockStore().legal_case.at(-1)!.id,
    });
  });

  it("closes a mediation as resolved only with the agreement", async () => {
    expect(
      await closeMediationAction({
        mediationId: 3,
        outcome: "resolved",
        closedDate: "2026-10-01",
        agreementTerms: "",
      })
    ).toMatchObject({ resultCode: 422, message: "Record the agreement the parties reached" });
    expect(
      (
        await closeMediationAction({
          mediationId: 3,
          outcome: "resolved",
          closedDate: "2026-10-01",
          agreementTerms: "Uncontested divorce.",
        })
      ).success
    ).toBe(true);
  });
});
