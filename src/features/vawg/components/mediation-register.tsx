"use client";
import { LocationFilter } from "@/components/data-table/location-filter";
import { hasLocation } from "@/lib/api/location";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Download,
  Eye,
  Gavel,
  Loader2,
  Lock,
  Paperclip,
  Pencil,
  Trash2,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { dateSortValue } from "@/components/data-table/sorting";
import { TableCard } from "@/components/data-table/table-card";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { pillarLook } from "@/components/portal/pillars";
import { Button } from "@/components/ui/button";
import { DocumentViewer, type ViewedDocument } from "@/components/ui/document-viewer";
import { FormBanner } from "@/components/ui/form-banner";
import { RecordDrawer } from "@/components/ui/record-drawer";
import { DocumentRow, FieldGrid, SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { useRecordDetail } from "@/components/ui/use-record-detail";
import type { ListQuery } from "@/lib/api/list";
import { formatDate, initials } from "@/lib/format";
import { listMediationsAction, loadMediationDetailAction, viewCaseFileAction } from "../actions";
import {
  mediationOutcomeLabels,
  VAWG_PILLAR_ID,
  type CaseDocument,
  type MediationCaseView,
  type MediationPermissions,
  type MediationSessionView,
  type VawgWorkspace,
} from "../model";
import { AttachCaseFileDialog, OpenCaseDialog } from "./case-dialogs";
import { SessionCard } from "./case-drawer";
import { CloseMediationDialog, EditMediationDialog } from "./mediation-dialogs";
import { MediationSessionDialog, RemoveSessionDialog } from "./session-dialogs";

const text = "font-medium text-creaw-ink-soft";
const iconButton =
  "flex size-[34px] items-center justify-center rounded-lg text-creaw-body hover:bg-[#F4EEE8]";

/** "Open" while a mediation runs, else how it ended. */
export const mediationStatusLabel = (outcome: string | null) =>
  outcome ? (mediationOutcomeLabels[outcome] ?? outcome) : "Open";
const statusTone = (outcome: string | null): StatusTone =>
  outcome === "resolved"
    ? "success"
    : outcome === "escalated"
      ? "info"
      : outcome === null
        ? "warning"
        : "neutral";

const columns: DataColumn<MediationCaseView>[] = [
  {
    id: "case",
    header: "Mediation",
    sortValue: (row) => row.id,
    cell: (row) => (
      <div>
        <span className="whitespace-nowrap font-semibold">{row.number}</span>
        <p className="text-[12.5px] text-creaw-faint">{row.survivor}</p>
      </div>
    ),
  },
  {
    id: "type",
    header: "Dispute",
    sortValue: (row) => row.disputeType,
    cell: (row) => <span className={text}>{row.disputeType}</span>,
  },
  {
    id: "mediator",
    header: "Mediator",
    sortValue: (row) => row.mediator ?? "",
    cell: (row) => <span className={text}>{row.mediator ?? "Not assigned"}</span>,
  },
  {
    id: "sessions",
    header: "Sessions",
    sortValue: (row) => row.sessionCount,
    cell: (row) => <span className={text}>{row.sessionCount}</span>,
  },
  {
    id: "nextDate",
    header: "Next session",
    sortValue: (row) =>
      row.nextSessionDate ? dateSortValue(row.nextSessionDate) : Number.MAX_SAFE_INTEGER,
    cell: (row) => (
      <span className={`whitespace-nowrap ${text}`}>
        {row.nextSessionDate ? formatDate(row.nextSessionDate) : "—"}
      </span>
    ),
  },
  {
    id: "outcome",
    header: "Status",
    sortValue: (row) => mediationStatusLabel(row.outcome),
    cell: (row) => (
      <StatusBadge tone={statusTone(row.outcome)}>{mediationStatusLabel(row.outcome)}</StatusBadge>
    ),
  },
];

const chips = ["All", "open", "resolved", "unresolved", "escalated", "withdrawn"] as const;

/** One mediation as the record panel: overview, sessions and files. */
function MediationDrawer({
  mediation,
  sessions,
  loading,
  can,
  openingId,
  onClose,
  onEdit,
  onLogSession,
  onEditSession,
  onRemoveSession,
  onCloseMediation,
  onEscalate,
  onAttach,
  onView,
}: {
  mediation: MediationCaseView | null;
  sessions: MediationSessionView[] | null;
  loading: boolean;
  can: MediationPermissions;
  openingId: number | null;
  onClose: () => void;
  onEdit: () => void;
  onLogSession: () => void;
  onEditSession: (session: MediationSessionView) => void;
  onRemoveSession: (session: MediationSessionView) => void;
  onCloseMediation: () => void;
  onEscalate: () => void;
  onAttach: () => void;
  onView: (documentId: number) => void;
}) {
  if (!mediation) return null;
  const look = pillarLook(VAWG_PILLAR_ID);
  const list = sessions ?? [];
  const closed = mediation.closed !== null;
  const locked = !can.edit || closed;
  return (
    <RecordDrawer
      open
      onClose={onClose}
      initials={initials(mediation.survivor)}
      kind="Mediation · VAWG"
      title={`${mediation.number} · ${mediation.survivor}`}
      subtitle={`${mediation.disputeType} · ${mediation.mediator ?? "Mediator not assigned"}`}
      accent={look?.color}
      tint={look?.tint}
      status={
        <StatusBadge tone={statusTone(mediation.outcome)}>
          {mediationStatusLabel(mediation.outcome)}
        </StatusBadge>
      }
      actions={
        <>
          <Button variant="outline" size="sm" disabled={locked} onClick={onEdit}>
            <Pencil />
            Edit
          </Button>
          <Button size="sm" disabled={locked} onClick={onLogSession}>
            <CalendarClock />
            Log session
          </Button>
          <Button variant="outline" size="sm" disabled={locked} onClick={onCloseMediation}>
            <Lock />
            Close mediation
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={locked || !can.openCase}
            onClick={onEscalate}
          >
            <Gavel />
            Escalate to court
          </Button>
          <Button variant="outline" size="sm" disabled={!can.attach} onClick={onAttach}>
            <Paperclip />
            Attach
          </Button>
        </>
      }
      tabs={[
        {
          id: "overview",
          label: "Overview",
          content: (
            <FieldGrid
              fields={[
                ["Mediation", mediation.number],
                ["Survivor", mediation.survivor],
                ["Dispute type", mediation.disputeType],
                ["Mediator", mediation.mediator ?? "Not assigned"],
                ["Respondent", mediation.respondent ?? "—"],
                ["Opened", formatDate(mediation.opened)],
                [
                  "Next session",
                  mediation.nextSessionDate ? formatDate(mediation.nextSessionDate) : "—",
                ],
                ["Status", mediationStatusLabel(mediation.outcome)],
                ["Closed", mediation.closed ? formatDate(mediation.closed) : "—"],
                ...(mediation.escalatedCase
                  ? ([["Legal case", mediation.escalatedCase]] as [string, string][])
                  : []),
                ...(mediation.agreementTerms
                  ? ([
                      [
                        "Agreement reached",
                        <span key="agreement" className="whitespace-pre-wrap break-words">
                          {mediation.agreementTerms}
                        </span>,
                      ],
                    ] as [string, React.ReactNode][])
                  : []),
              ]}
            />
          ),
        },
        {
          id: "sessions",
          label: `Sessions (${mediation.sessionCount})`,
          content: (
            <div className="flex flex-col gap-2.5">
              <SectionTitle note={closed ? "The mediation is closed" : undefined}>
                Mediation sessions
              </SectionTitle>
              {loading && (
                <p role="status" className="text-[13.5px] text-creaw-faint">
                  Loading sessions…
                </p>
              )}
              {[...list].reverse().map((session) => (
                <SessionCard
                  key={session.id}
                  title={`Session ${session.number}`}
                  session={session}
                  people={[
                    session.venue,
                    session.mediator,
                    session.attendedBy && `Attended by ${session.attendedBy}`,
                    session.respondentPresent === false && "Respondent absent",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  actions={
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label={`Edit session ${session.number}`}
                        disabled={locked}
                        onClick={() => onEditSession(session)}
                        className={iconButton}
                      >
                        <Pencil size={17} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove session ${session.number}`}
                        disabled={locked}
                        onClick={() => onRemoveSession(session)}
                        className={iconButton}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    </div>
                  }
                />
              ))}
              {!loading && list.length === 0 && (
                <p className="text-[13.5px] text-creaw-faint">No mediation sessions yet.</p>
              )}
            </div>
          ),
        },
        {
          id: "documents",
          label: "Documents",
          content: (
            <MediationFiles mediation={mediation} can={can} openingId={openingId} onView={onView} />
          ),
        },
      ]}
    />
  );
}

/** The mediation's files, e.g. a signed agreement. */
function MediationFiles({
  mediation,
  can,
  openingId,
  onView,
}: {
  mediation: MediationCaseView & { documents?: CaseDocument[] };
  can: MediationPermissions;
  openingId: number | null;
  onView: (documentId: number) => void;
}) {
  const files = mediation.documents ?? [];
  if (files.length === 0)
    return <p className="text-[13.5px] text-creaw-faint">No files attached yet.</p>;
  return (
    <div className="flex flex-col gap-2.5">
      {files.map((file) => (
        <DocumentRow
          key={file.id}
          name={file.name}
          detail="Mediation file"
          action={
            <button
              type="button"
              aria-label={`View ${file.name}`}
              aria-busy={openingId === file.id}
              disabled={!can.download || openingId != null}
              onClick={() => onView(file.id)}
              className={iconButton}
            >
              {openingId === file.id ? (
                <Loader2 size={19} aria-hidden="true" className="animate-spin" />
              ) : can.download ? (
                <Eye size={19} aria-hidden="true" />
              ) : (
                <Download size={19} aria-hidden="true" />
              )}
            </button>
          }
        />
      ))}
    </div>
  );
}

/** Every VAWG mediation, paged by the API, with its record panel and actions. */
export function MediationRegister({
  workspace,
  can,
  toolbar,
}: {
  workspace: Pick<VawgWorkspace, "mediations">;
  can: MediationPermissions;
  /** Extra buttons for the register's toolbar, e.g. opening a mediation. */
  toolbar?: React.ReactNode;
}) {
  const router = useRouter();
  const initial = workspace.mediations!;
  const list = usePagedList<MediationCaseView, ListQuery>(
    initial,
    { page: 1, pageSize: initial.pageSize },
    listMediationsAction
  );
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [modal, setModal] = useState<
    | { kind: "edit" }
    | { kind: "session"; session: MediationSessionView | null }
    | { kind: "remove"; session: MediationSessionView }
    | { kind: "close" }
    | { kind: "escalate" }
    | { kind: "attach" }
    | null
  >(null);
  const [viewing, setViewing] = useState<ViewedDocument | null>(null);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const detail = useRecordDetail(selectedId, loadMediationDetailAction);
  const row = list.data.items.find((item) => item.id === selectedId) ?? null;
  const selected = row
    ? { ...row, sessions: detail.data?.sessions ?? [], documents: detail.data?.documents ?? [] }
    : null;
  const filter = list.query.filters?.mediation_status;
  const active = filter === undefined ? "All" : String(filter);
  const done = (message: string) => {
    setModal(null);
    setFeedback(message);
    void list.refresh();
    detail.reload();
    router.refresh();
  };
  async function view(documentId: number) {
    if (!selected || openingId !== null) return;
    setError("");
    setOpeningId(documentId);
    try {
      const result = await viewCaseFileAction(selected.id, documentId, "mediation_case");
      if (result.success && result.document) setViewing(result.document);
      else setError(result.message);
    } catch {
      setError("Could not open the file. Please try again.");
    } finally {
      setOpeningId(null);
    }
  }
  return (
    <>
      <FormBanner tone="success">{feedback}</FormBanner>
      <FormBanner tone="error">{error}</FormBanner>
      {!modal && <FormBanner tone="error">{list.error}</FormBanner>}
      <TableCard
        title="Mediation register"
        subtitle="Disputes taken into mediation, with or without a legal case — open one for its sessions"
        actions={toolbar}
        chipsLabel="Status"
        chips={chips.map((value) => ({
          label: value === "All" ? value : mediationStatusLabel(value === "open" ? null : value),
          active: active === value,
          onSelect: () =>
            list.filter({ filters: value === "All" ? undefined : { mediation_status: value } }),
        }))}
        filters={
          <LocationFilter value={list.query} onChange={(location) => list.filter(location)} />
        }
        search={{
          value: search,
          label: "Search mediation register",
          onChange: (value) => {
            setSearch(value);
            list.filter({ search: value || undefined });
          },
        }}
        footer={
          <Pagination
            page={list.data.page}
            pageSize={list.data.pageSize as PageSize}
            totalItems={list.data.totalItems}
            hint="Click a row to open the mediation"
            onPageChange={(page) => list.filter({ page }, false)}
            onPageSizeChange={(pageSize) => list.filter({ pageSize })}
          />
        }
      >
        <DataTable
          framed={false}
          label="Mediation register"
          columns={columns}
          rows={list.data.items}
          getRowId={(item) => item.id}
          filtered={
            list.data.items.length === 0 &&
            (active !== "All" || search.length > 0 || hasLocation(list.query))
          }
          onRowOpen={(item) => setSelectedId(item.id)}
          rowOpenLabel={(item) => `Open ${item.number}`}
          sort={list.query.sort}
          onSortChange={(sort) => list.filter({ sort })}
        />
      </TableCard>
      <MediationDrawer
        mediation={modal === null ? selected : null}
        sessions={detail.data?.sessions ?? null}
        loading={detail.loading}
        can={can}
        openingId={openingId}
        onClose={() => setSelectedId(null)}
        onEdit={() => setModal({ kind: "edit" })}
        onLogSession={() => setModal({ kind: "session", session: null })}
        onEditSession={(session) => setModal({ kind: "session", session })}
        onRemoveSession={(session) => setModal({ kind: "remove", session })}
        onCloseMediation={() => setModal({ kind: "close" })}
        onEscalate={() => setModal({ kind: "escalate" })}
        onAttach={() => setModal({ kind: "attach" })}
        onView={(documentId) => void view(documentId)}
      />
      <MediationSessionDialog
        key={
          modal?.kind === "session"
            ? `session-${selectedId}-${modal.session?.id ?? "new"}`
            : "session-closed"
        }
        mediation={modal?.kind === "session" ? selected : null}
        session={modal?.kind === "session" ? modal.session : null}
        onClose={() => setModal(null)}
        onDone={done}
      />
      <RemoveSessionDialog
        target={modal?.kind === "remove" ? { kind: "mediation", session: modal.session } : null}
        onClose={() => setModal(null)}
        onDone={done}
      />
      <EditMediationDialog
        key={modal?.kind === "edit" ? `edit-${selectedId}` : "edit-closed"}
        mediation={modal?.kind === "edit" ? selected : null}
        onClose={() => setModal(null)}
        onDone={done}
      />
      <CloseMediationDialog
        key={modal?.kind === "close" ? `close-${selectedId}` : "close-closed"}
        mediation={modal?.kind === "close" ? selected : null}
        onClose={() => setModal(null)}
        onDone={done}
      />
      <OpenCaseDialog
        key={modal?.kind === "escalate" ? `escalate-${selectedId}` : "escalate-closed"}
        open={modal?.kind === "escalate"}
        escalate={modal?.kind === "escalate" ? selected : null}
        onClose={() => setModal(null)}
        onDone={done}
      />
      <AttachCaseFileDialog
        key={modal?.kind === "attach" ? `attach-${selectedId}` : "attach-closed"}
        legalCase={null}
        mediation={modal?.kind === "attach" ? selected : null}
        onClose={() => setModal(null)}
        onDone={done}
      />
      <DocumentViewer document={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
