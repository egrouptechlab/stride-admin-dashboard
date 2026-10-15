import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
vi.mock("./actions", () => ({
  listReportsAction: vi.fn(),
  addDeadlineAction: vi.fn(),
  submitReportAction: vi.fn(),
  exportReportsAction: vi.fn(),
  viewReportDocumentAction: vi.fn(),
}));
import { ReportingContent } from "./components";
import { viewReportDocumentAction } from "./actions";
import type { ReportView } from "./api";

const submitted = (documentId: number | null): ReportView => ({
  key: "narrative-6",
  id: 6,
  type: "narrative",
  title: "WEE financial report — H1",
  project: "Jasiri Business Grants — 2026",
  pillarId: 2,
  pillar: "WEE",
  ownerId: 3,
  ownerName: "Samuel Ndegwa",
  applicationId: null,
  periodStart: "2026-01-01",
  periodEnd: "2026-06-30",
  dueDate: "2026-08-31",
  status: "submitted",
  submittedDate: "2026-08-28",
  documentId,
});
const renderSubmitted = (report: ReportView) =>
  render(
    <ReportingContent
      initial={{ items: [report], page: 1, pageSize: 25, totalItems: 1, totalPages: 1 }}
      catalog={{
        projects: [{ id: 1, pillar_id: 2, name: report.project, donor_id: null }],
        pillars: [{ id: 2, name: "WEE", lead_user_id: 3 }],
      }}
      canManage
      canExport={false}
      narrativePillars={[2]}
    />
  );

afterEach(cleanup);
describe("reporting calendar", () => {
  it("shows overdue alert and owner and pillar filters", () => {
    render(
      <ReportingContent
        initial={{
          items: [
            {
              key: "narrative-1",
              id: 1,
              type: "narrative",
              title: "SRHR report",
              project: "SRHR",
              pillarId: 3,
              pillar: "SRHR",
              ownerId: 9,
              ownerName: "Amina Wekesa",
              applicationId: null,
              periodStart: "2026-07-01",
              periodEnd: "2026-09-01",
              dueDate: "2026-09-01",
              status: "overdue",
              submittedDate: null,
              documentId: null,
            },
          ],
          page: 1,
          pageSize: 25,
          totalItems: 1,
          totalPages: 1,
        }}
        catalog={{
          projects: [{ id: 1, pillar_id: 3, name: "SRHR", donor_id: null }],
          pillars: [{ id: 3, name: "SRHR", lead_user_id: 9 }],
        }}
        canManage
        canExport={false}
      />
    );
    expect(screen.getByText(/1 report overdue/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Pillar")).toBeInTheDocument();
    expect(screen.getByLabelText("Owner")).toBeInTheDocument();
  });

  it("frames reports due like the design and opens a report from its row", () => {
    render(
      <ReportingContent
        heading={{
          title: "Reporting calendar",
          section: "Reporting",
          description: "Donor and grant reports across pillars",
        }}
        initial={{
          items: [
            {
              key: "narrative-1",
              id: 1,
              type: "narrative",
              title: "SRHR report",
              project: "SRHR programme",
              pillarId: 3,
              pillar: "SRHR",
              ownerId: 9,
              ownerName: "Amina Wekesa",
              applicationId: null,
              periodStart: "2026-07-01",
              periodEnd: "2026-09-01",
              dueDate: "2026-09-01",
              status: "pending",
              submittedDate: null,
              documentId: null,
            },
          ],
          page: 1,
          pageSize: 25,
          totalItems: 1,
          totalPages: 1,
        }}
        catalog={{
          projects: [{ id: 1, pillar_id: 3, name: "SRHR programme", donor_id: null }],
          pillars: [{ id: 3, name: "SRHR", lead_user_id: 9 }],
        }}
        canManage
        canExport
        narrativePillars={[3]}
      />
    );
    const header = screen
      .getByRole("heading", { level: 1, name: "Reporting calendar" })
      .closest("[data-page-heading]") as HTMLElement;
    // Page headers carry no buttons; a list\'s actions sit beside the list.
    expect(within(header).queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Add deadline" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Reports due" })).toBeInTheDocument();
    expect(
      screen.getByText("Click a report to upload the submission or view what was sent")
    ).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Donor / programme" })).toBeInTheDocument();
    expect(screen.getByText("Owner · Amina Wekesa")).toBeInTheDocument();
    fireEvent.click(screen.getByText("SRHR report"));
    expect(screen.getByRole("dialog", { name: "Upload report submission" })).toBeInTheDocument();
  });

  it("counts every overdue report in scope, not only this page's", () => {
    render(
      <ReportingContent
        initial={{
          items: [],
          page: 1,
          pageSize: 25,
          totalItems: 40,
          totalPages: 2,
          facets: { status: { overdue: 3, pending: 30, submitted: 7 } },
        }}
        catalog={{ projects: [], pillars: [] }}
        canManage={false}
        canExport={false}
      />
    );
    expect(screen.getByText(/3 reports overdue/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Reports" }).nextSibling).toHaveTextContent("40");
    expect(screen.getByRole("heading", { name: "Submitted" }).nextSibling).toHaveTextContent("7");
  });

  it("opens a submitted report's details even when no document was attached", () => {
    renderSubmitted(submitted(null));
    fireEvent.click(screen.getByRole("button", { name: "View WEE financial report — H1" }));
    const dialog = screen.getByRole("dialog", { name: "WEE financial report — H1" });
    expect(dialog).toHaveTextContent("Submitted28 Aug 2026");
    expect(dialog).toHaveTextContent("No document was attached to this submission.");
    expect(within(dialog).queryByRole("button", { name: "View document" })).toBeNull();
    expect(viewReportDocumentAction).not.toHaveBeenCalled();
  });

  it("opens the submitted document from the report's details", async () => {
    vi.mocked(viewReportDocumentAction).mockResolvedValue({
      success: false,
      resultCode: 403,
      message: "Permission denied",
      document: null,
    } as never);
    renderSubmitted(submitted(81));
    fireEvent.click(screen.getByRole("button", { name: "View WEE financial report — H1" }));
    const dialog = screen.getByRole("dialog", { name: "WEE financial report — H1" });
    fireEvent.click(within(dialog).getByRole("button", { name: "View document" }));
    await waitFor(() => expect(viewReportDocumentAction).toHaveBeenCalledWith("narrative", 6));
    // A failed open says why, inside the dialog.
    expect(await within(dialog).findByText("Permission denied")).toBeInTheDocument();
  });
});
