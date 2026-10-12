"use client";
import Link from "next/link";
import {
  CalendarClock,
  ChevronRight,
  Download,
  Eye,
  FolderOpen,
  Gavel,
  Handshake,
  HeartHandshake,
  Landmark,
  Loader2,
  Lock,
  Paperclip,
  Pencil,
  Scale,
  Stethoscope,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { RecordDrawer } from "@/components/ui/record-drawer";
import { RecordSection } from "@/components/ui/record-section";
import { DocumentRow, FieldGrid, SectionTitle, Timeline } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { pillarLook } from "@/components/portal/pillars";
import { formatDate } from "@/lib/format";
import {
  courtSessionTypeLabels,
  sessionOutcomeLabels,
  VAWG_PILLAR_ID,
  type CourtSessionView,
  type LegalCaseView,
  type MediationSessionView,
} from "../model";
import { courtStatusLabel, courtStatusTone } from "./status";

/** "Held", or "Adjourned — accused absent", with the next date when one was set. */
export function sessionSummary(session: CourtSessionView | MediationSessionView) {
  const outcome =
    session.outcome === "adjourned" && session.adjournmentReason
      ? `Adjourned — ${session.adjournmentReason}`
      : sessionOutcomeLabels[session.outcome];
  return session.nextDate ? `${outcome} · next ${formatDate(session.nextDate)}` : outcome;
}

/** One sitting as a card: what it was, when, what happened, who was there, and notes. */
export function SessionCard({
  title,
  session,
  people,
  actions,
}: {
  title: string;
  session: CourtSessionView | MediationSessionView;
  /** e.g. "Kibera Law Courts · Hon. R. Wanjiku". */
  people: string;
  actions?: React.ReactNode;
}) {
  return (
    <article
      aria-label={title}
      className="flex flex-col gap-1.5 rounded-xl border border-creaw-line bg-white px-3.5 py-3"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex flex-col">
          <span className="text-sm font-semibold">{title}</span>
          <span className="text-[12.5px] text-creaw-faint">
            {formatDate(session.date)} · {sessionSummary(session)}
          </span>
        </span>
        {actions}
      </div>
      {people && <span className="text-[13px]">{people}</span>}
      {session.notes && <span className="whitespace-pre-wrap break-words">{session.notes}</span>}
    </article>
  );
}

const courtSessionTitle = (session: CourtSessionView) =>
  `Session ${session.number} · ${courtSessionTypeLabels[session.type]}`;

const iconButton =
  "flex size-[34px] items-center justify-center rounded-lg text-creaw-body hover:bg-[#F4EEE8]";

/** A legal case as the design's record panel: overview, case files and history. */
export function CaseDrawer({
  legalCase,
  can,
  onClose,
  onEdit,
  onLogSession,
  onEditSession,
  onRemoveSession,
  onCloseCase,
  onAttach,
  onView,
  openingId = null,
  onCounsel,
  detailLoading = false,
}: {
  legalCase: LegalCaseView | null;
  /** True while the case's counselling and files are loading. */
  detailLoading?: boolean;
  can: { edit: boolean; attach: boolean; download: boolean; counsel?: boolean; close?: boolean };
  onClose: () => void;
  /** Opens the counselling log for this case's survivor; omitted when not offered. */
  onCounsel?: () => void;
  onEdit: () => void;
  onLogSession: () => void;
  onEditSession: (session: CourtSessionView) => void;
  onRemoveSession: (session: CourtSessionView) => void;
  onCloseCase: () => void;
  /** Opens the attach dialog, preset to a missing form when given. */
  onAttach: (documentType?: string) => void;
  onView: (documentId: number) => void;
  /** The file being opened; every file button waits while one opens. */
  openingId?: number | null;
}) {
  if (!legalCase) return null;
  const look = pillarLook(VAWG_PILLAR_ID);
  const fileCount = legalCase.documents.length + legalCase.missing.length;
  const closed = !!legalCase.closed || legalCase.courtStatus === "closed";
  const fields: [string, React.ReactNode][] = [
    ["Case number", legalCase.number],
    ["Survivor", legalCase.survivor],
    ["Case type", legalCase.caseType],
    ["Court", legalCase.court ?? "—"],
    ["Court file number", legalCase.courtFileNumber ?? "—"],
    ["OB number", legalCase.obNumber ?? "—"],
    ["Assigned officer", legalCase.assignedOfficer ?? "Not assigned"],
    ["Counsellor", legalCase.counsellor ?? "Not assigned"],
    ["Advocate", legalCase.advocate ?? "Not assigned"],
    ["Next court date", legalCase.nextCourtDate ? formatDate(legalCase.nextCourtDate) : "Pending"],
    ["Court status", courtStatusLabel(legalCase.courtStatus)],
    [
      "Court sessions",
      legalCase.sessionCount
        ? `${legalCase.sessionCount} · ${legalCase.adjournmentCount} adjourned`
        : "None yet",
    ],
    ...(legalCase.mediationCaseNumber
      ? ([["Escalated from mediation", legalCase.mediationCaseNumber]] as [string, string][])
      : []),
  ];
  // Everything that happened to the case, newest first; same-day events keep this order.
  const dated: { date: string; icon: React.ReactNode; title: string; detail: string }[] = [
    {
      date: legalCase.opened,
      icon: <Scale size={15} />,
      title: `Case opened · ${legalCase.caseType}`,
      detail: formatDate(legalCase.opened),
    },
    ...legalCase.mediationSessions.map((session) => ({
      date: session.date,
      icon: <Handshake size={15} />,
      title: `Mediation session ${session.number}`,
      detail: `${formatDate(session.date)} · ${sessionSummary(session)}`,
    })),
    ...legalCase.courtSessions.map((session) => ({
      date: session.date,
      icon: <Landmark size={15} />,
      title: courtSessionTitle(session),
      detail: `${formatDate(session.date)} · ${sessionSummary(session)}`,
    })),
    ...legalCase.counselling.map((session) => ({
      date: session.date,
      icon: <Stethoscope size={15} />,
      title: session.counsellor
        ? `Counselling session ${session.number} · ${session.counsellor}`
        : `Counselling session ${session.number} logged`,
      detail: formatDate(session.date),
    })),
    ...(legalCase.ruling
      ? [
          {
            date: legalCase.ruling,
            icon: <Gavel size={15} />,
            title: "Ruling delivered",
            detail: formatDate(legalCase.ruling),
          },
        ]
      : []),
    ...(legalCase.closed
      ? [
          {
            date: legalCase.closed,
            icon: <FolderOpen size={15} />,
            title: "Case closed",
            detail: formatDate(legalCase.closed),
          },
        ]
      : []),
  ];
  const timeline = dated
    .map((event, index) => ({ ...event, index }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.index - a.index)
    .map(({ icon, title, detail }) => ({ icon, title, detail }));
  return (
    <RecordDrawer
      open
      onClose={onClose}
      initials="VC"
      kind="Legal case · VAWG"
      title={`${legalCase.number} · ${legalCase.survivor}`}
      subtitle={`${legalCase.caseType} · ${legalCase.court ?? "Court not assigned"}`}
      accent={look?.color}
      tint={look?.tint}
      status={
        <StatusBadge tone={courtStatusTone(legalCase.courtStatus)}>
          {courtStatusLabel(legalCase.courtStatus)}
        </StatusBadge>
      }
      actions={
        <>
          <Button variant="outline" size="sm" disabled={!can.edit} onClick={onEdit}>
            <Pencil />
            Edit
          </Button>
          <Button variant="outline" size="sm" disabled={!can.edit || closed} onClick={onLogSession}>
            <CalendarClock />
            Log court session
          </Button>
          <Button variant="outline" size="sm" disabled={!can.close || closed} onClick={onCloseCase}>
            <Lock />
            Close case
          </Button>
          <Button size="sm" disabled={!can.attach} onClick={() => onAttach()}>
            <Paperclip />
            Attach
          </Button>
          {onCounsel && (
            <Button variant="outline" size="sm" disabled={!can.counsel} onClick={onCounsel}>
              <HeartHandshake />
              Log counselling
            </Button>
          )}
        </>
      }
      tabs={[
        {
          id: "overview",
          label: "Overview",
          content: (
            <div className="flex flex-col gap-[22px]">
              <FieldGrid fields={fields} />
              <RecordSection
                status={legalCase.status}
                statusDescription={legalCase.statusDescription}
                created={legalCase.created}
                updated={legalCase.updated}
                notes={[
                  [
                    "Outcome notes",
                    <span key="outcome-notes" className="whitespace-pre-wrap break-words">
                      {legalCase.outcomeNotes ?? "—"}
                    </span>,
                  ],
                ]}
              />
              {legalCase.participantId && (
                <section className="flex flex-col gap-2.5">
                  <SectionTitle>Linked records</SectionTitle>
                  <Link
                    href="/participants"
                    className="flex items-center gap-3 rounded-xl border border-creaw-line bg-white px-3.5 py-3 hover:border-[#E2C7B6]"
                  >
                    <Gavel size={20} aria-hidden="true" style={{ color: look?.color }} />
                    <span className="flex flex-1 flex-col">
                      <span className="text-sm font-semibold">{legalCase.survivor}</span>
                      <span className="text-[12.5px] text-creaw-faint">
                        Participant · Participant registry
                      </span>
                    </span>
                    <ChevronRight size={20} aria-hidden="true" className="text-[#A39A92]" />
                  </Link>
                </section>
              )}
            </div>
          ),
        },
        {
          id: "sessions",
          label: detailLoading ? "Sessions" : `Sessions (${legalCase.courtSessions.length})`,
          content: detailLoading ? (
            <p role="status" className="text-[13.5px] text-creaw-faint">
              Loading sessions…
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              <SectionTitle
                note={
                  closed
                    ? "The case is closed"
                    : "The court status and next date follow the latest session"
                }
              >
                Court sessions
              </SectionTitle>
              {[...legalCase.courtSessions].reverse().map((session) => (
                <SessionCard
                  key={session.id}
                  title={courtSessionTitle(session)}
                  session={session}
                  people={[
                    session.court,
                    session.presidingOfficer,
                    session.attendedBy && `Attended by ${session.attendedBy}`,
                    session.accusedPresent === false && "Accused absent",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  actions={
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label={`Edit session ${session.number}`}
                        disabled={!can.edit || closed}
                        onClick={() => onEditSession(session)}
                        className={iconButton}
                      >
                        <Pencil size={17} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove session ${session.number}`}
                        disabled={!can.edit || closed}
                        onClick={() => onRemoveSession(session)}
                        className={iconButton}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    </div>
                  }
                />
              ))}
              {legalCase.courtSessions.length === 0 && (
                <p className="text-[13.5px] text-creaw-faint">No court sessions logged yet.</p>
              )}
              {legalCase.mediationSessions.length > 0 && (
                <>
                  <SectionTitle note={legalCase.mediationCaseNumber ?? undefined}>
                    Mediation before court
                  </SectionTitle>
                  {[...legalCase.mediationSessions].reverse().map((session) => (
                    <SessionCard
                      key={session.id}
                      title={`Mediation session ${session.number}`}
                      session={session}
                      people={[session.venue, session.mediator].filter(Boolean).join(" · ")}
                    />
                  ))}
                </>
              )}
            </div>
          ),
        },
        {
          id: "documents",
          label: detailLoading ? "Documents & photos" : `Documents & photos (${fileCount})`,
          content: detailLoading ? (
            <p role="status" className="text-[13.5px] text-creaw-faint">
              Loading case files…
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              <SectionTitle note={`${legalCase.documents.length} of ${fileCount} attached`}>
                Documents
              </SectionTitle>
              {legalCase.documents.map((file) => (
                <DocumentRow
                  key={file.id}
                  name={file.name}
                  detail="Case file"
                  action={
                    <div className="flex gap-1">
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
                        ) : (
                          <Eye size={19} aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={`Download ${file.name}`}
                        aria-busy={openingId === file.id}
                        disabled={!can.download || openingId != null}
                        onClick={() => onView(file.id)}
                        className={iconButton}
                      >
                        {openingId === file.id ? (
                          <Loader2 size={19} aria-hidden="true" className="animate-spin" />
                        ) : (
                          <Download size={19} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  }
                />
              ))}
              {legalCase.missing.map((name) => (
                <DocumentRow
                  key={name}
                  missing
                  name={name}
                  detail={`Missing — required for a ${legalCase.caseType.toLowerCase()} case`}
                  action={
                    <Button
                      size="sm"
                      disabled={!can.attach}
                      aria-label={`Attach ${name}`}
                      onClick={() => onAttach(name)}
                    >
                      <Paperclip />
                      Attach
                    </Button>
                  }
                />
              ))}
              {fileCount === 0 && (
                <p className="text-[13.5px] text-creaw-faint">No case files yet.</p>
              )}
            </div>
          ),
        },
        {
          id: "activity",
          label: "Activity",
          content: <Timeline events={timeline} />,
        },
      ]}
    />
  );
}
