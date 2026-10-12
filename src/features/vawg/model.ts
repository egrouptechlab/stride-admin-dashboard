/** View models shared by the VAWG case server code and its client components. */
import type { PaginatedData } from "@/types/api";

/** The VAWG pillar's fixed id. */
export const VAWG_PILLAR_ID = 1;

/** Court statuses a legal case moves through, in court order. */
export const courtStatuses = [
  "police_investigation",
  "mediation",
  "plea_taken",
  "mention",
  "in_hearing",
  "judgment_delivered",
  "closed",
] as const;

/** Court sittings a legal case moves through. */
export const courtSessionTypes = ["plea", "mention", "hearing", "judgment"] as const;
export type CourtSessionType = (typeof courtSessionTypes)[number];
export const courtSessionTypeLabels: Record<CourtSessionType, string> = {
  plea: "Plea",
  mention: "Mention",
  hearing: "Hearing",
  judgment: "Judgment",
};
export const courtOutcomes = ["held", "adjourned", "judgment_delivered"] as const;
export type CourtOutcome = (typeof courtOutcomes)[number];
export const mediationSessionOutcomes = ["held", "adjourned"] as const;
export type MediationSessionOutcome = (typeof mediationSessionOutcomes)[number];
export const sessionOutcomeLabels: Record<CourtOutcome, string> = {
  held: "Held",
  adjourned: "Adjourned",
  judgment_delivered: "Judgment delivered",
};
/** How a mediation can be closed by hand; escalation happens by opening a legal case. */
export const mediationCloseOutcomes = ["resolved", "unresolved", "withdrawn"] as const;
export type MediationCloseOutcome = (typeof mediationCloseOutcomes)[number];
export const mediationOutcomeLabels: Record<string, string> = {
  resolved: "Resolved",
  unresolved: "Unresolved",
  escalated: "Escalated to court",
  withdrawn: "Withdrawn",
};

/** One court sitting of a legal case. */
export interface CourtSessionView {
  id: number;
  /** The case's 1st, 2nd, 3rd… sitting. */
  number: number;
  type: CourtSessionType;
  date: string;
  outcome: CourtOutcome;
  adjournmentReason: string | null;
  nextDate: string | null;
  court: string | null;
  presidingOfficer: string | null;
  attendedBy: string | null;
  accusedPresent: boolean | null;
  /** As the API sends it. */
  notes: string | null;
}

/** One mediation sitting. */
export interface MediationSessionView {
  id: number;
  number: number;
  date: string;
  outcome: MediationSessionOutcome;
  adjournmentReason: string | null;
  nextDate: string | null;
  venue: string | null;
  mediator: string | null;
  attendedBy: string | null;
  respondentPresent: boolean | null;
  notes: string | null;
}

/** A dispute in mediation, as the register and its drawer show it. */
export interface MediationCaseView {
  id: number;
  /** e.g. "CRW-MED-0003". */
  number: string;
  survivor: string;
  enrollmentId: number;
  disputeType: string;
  caseTypeId: number;
  opened: string;
  mediator: string | null;
  respondent: string | null;
  /** null while the mediation is open. */
  outcome: string | null;
  agreementTerms: string | null;
  closed: string | null;
  /** The legal case it escalated into, e.g. "CRW-VAWG-0001". */
  escalatedCase: string | null;
  sessionCount: number;
  lastSessionDate: string | null;
  nextSessionDate: string | null;
  updated: string | null;
  /** Loaded when the drawer opens; empty in the register. */
  sessions: MediationSessionView[];
}

/** What a mediation's drawer loads when it opens. */
export interface MediationDetail {
  sessions: MediationSessionView[];
  documents: CaseDocument[];
}

export interface CaseDocument {
  id: number;
  /** e.g. "P3 form". */
  name: string;
}

export interface LegalCaseView {
  id: number;
  /** e.g. "CRW-VAWG-0001". */
  number: string;
  /** The survivor's full name. */
  survivor: string;
  participantId: number | null;
  enrollmentId: number;
  caseType: string;
  caseTypeId: number;
  /** "Mediation/ADR first" or "Court, direct", from the case type. */
  route: string;
  /** Raw court_status, e.g. "in_hearing"; null before the case reaches court. */
  courtStatus: string | null;
  court: string | null;
  assignedOfficer: string | null;
  nextCourtDate: string | null;
  courtFileNumber: string | null;
  obNumber: string | null;
  counsellor: string | null;
  advocate: string | null;
  mediationAttempted: boolean;
  mediationOutcome: string | null;
  opened: string;
  ruling: string | null;
  closed: string | null;
  /** Whether the case type needs P3 and PRC forms in the court file. */
  requiresForms: boolean;
  status: string;
  /** Why the record has its status, e.g. a deactivation reason. */
  statusDescription: string | null;
  /** As the API sends it: masked. */
  outcomeNotes: string | null;
  created: string | null;
  updated: string | null;
  /** Court sittings logged, how many were adjourned, and the latest one's date. */
  sessionCount: number;
  adjournmentCount: number;
  lastSessionDate: string | null;
  /** The mediation this case was escalated from, e.g. "CRW-MED-0001". */
  mediationCaseNumber: string | null;
  /** Counselling, sessions, files and missing forms load with the case's detail; empty in the register. */
  counselling: { number: number; date: string; counsellor: string | null }[];
  courtSessions: CourtSessionView[];
  /** The escalated mediation's sessions, for users who may view mediation. */
  mediationSessions: MediationSessionView[];
  documents: CaseDocument[];
  /** Forms this case type requires that are not on file, e.g. "P3 form". */
  missing: string[];
}

/** What a case's drawer loads when it opens. */
export interface CaseDetail {
  counselling: LegalCaseView["counselling"];
  courtSessions: CourtSessionView[];
  mediationSessions: MediationSessionView[];
  documents: CaseDocument[];
  missing: string[];
}

export const counsellingTypes = ["psychological_first_aid", "follow_up"] as const;
export type CounsellingType = (typeof counsellingTypes)[number];
export const counsellingTypeLabels: Record<CounsellingType, string> = {
  psychological_first_aid: "Psychological first aid",
  follow_up: "Follow-up",
};

export type CounsellorKind = "staff" | "provider";
/** Who gave a session: a name (never an id) and, when known, staff or external. */
export interface CounsellorView {
  name: string;
  kind: CounsellorKind | null;
}
export interface CounsellorOption {
  kind: CounsellorKind;
  id: number;
  name: string;
  detail: string;
}

export interface CounsellingSessionView {
  id: number;
  enrollmentId: number;
  /** The survivor's 1st, 2nd, 3rd… session. */
  number: number;
  date: string;
  /** Null for a type outside the list (older records). */
  type: CounsellingType | null;
  counsellor: CounsellorView;
  counsellorRef: { kind: CounsellorKind; id: number } | null;
  /** As the API sends it: masked. */
  notes: string | null;
}

/** One survivor's counselling; the sessions themselves load when their record opens. */
export interface SurvivorCounselling {
  enrollmentId: number;
  participantId: number | null;
  name: string;
  /** Sessions logged, and the latest one's date, type and counsellor. */
  sessionCount: number;
  lastDate: string | null;
  lastType: CounsellingType | null;
  lastCounsellor: CounsellorView | null;
  caseNumber: string | null;
}

/** Headline counts for the VAWG pillar page. */
export interface VawgSummary {
  survivors: number;
  openCases: number;
  sessions: number;
  sessionsThisQuarter: number;
  concluded: number;
  /** Null when the user cannot view mediation. */
  openMediations: number | null;
  mediationsResolvedThisQuarter: number | null;
}

/** The options VAWG's dialogs offer, loaded when a dialog opens. */
export interface CaseFormOptions {
  /** VAWG enrollments a new case can be opened for, labelled with the survivor. */
  survivors: { enrollmentId: number; label: string }[];
  /** Each type's usual starting point: mediation first, or straight to court. */
  caseTypes: { id: number; name: string; route: string | null }[];
}
export interface CounsellingFormOptions {
  /** Survivors, with the sessions already logged so the form can say which is next. */
  survivors: { enrollmentId: number; label: string; sessionCount: number }[];
  /** Active staff and external counsellors. */
  counsellors: CounsellorOption[];
}

/** What the VAWG page renders: page 1 of each register, ready for the server to hand over. */
export interface VawgWorkspace {
  cases: PaginatedData<LegalCaseView>;
  /** Every survivor's counselling; null when the user cannot view counselling. */
  counselling: PaginatedData<SurvivorCounselling> | null;
  /** Mediation cases; null when the user cannot view mediation. */
  mediations: PaginatedData<MediationCaseView> | null;
  /** The signed-in user, so a staff counsellor's own name can be the default. */
  currentUserId: number | null;
}

/** What the signed-in user may do with mediation. */
export interface MediationPermissions {
  edit: boolean;
  /** May open a legal case, which escalating needs as well. */
  openCase: boolean;
  attach: boolean;
  download: boolean;
}

/** What the signed-in user may do with counselling. */
export interface CounsellingPermissions {
  log: boolean;
}
