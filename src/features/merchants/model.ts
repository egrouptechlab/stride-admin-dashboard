import type { SortState } from "@/components/data-table/sorting";
/** View models and labels for onboarding (spec ONB-01 to ONB-06), shared by server and client. */
import type { StatusLooks } from "@/lib/status";

export interface Option {
  code: string;
  name: string;
}

export interface MerchantOptions {
  countries: Option[];
  organisationTypes: Option[];
  addressTypes: Option[];
  relationships: Option[];
  idTypes: Option[];
  documentTypes: { organisation: Option[]; person: Option[] };
}

export interface MerchantSummary {
  id: number;
  legalName: string;
  tradingName: string;
  registrationNumber: string | null;
  countryCode: string;
  merchantCode: string | null;
  status: string;
  kybStatus: string;
  stage: string;
  effectiveStatus: string;
  features: { feature: string; status: string }[];
  documentCount: number;
  /** null where the source doesn't send it. */
  organisationType: string | null;
  /** Documents still `UPLOADED`, waiting for a reviewer. */
  documentsAwaitingReview: number | null;
  /** Live people linked to the merchant (directors, owners, contacts). */
  peopleCount: number | null;
  /** Live merchant portal users. */
  userCount: number | null;
  /** Who captured the merchant. */
  createdBy: Actor | null;
  createdAt: string;
  updatedAt: string;
}

export interface AddressView {
  addressType: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
  countryCode: string;
}

export interface PersonView {
  linkId: number;
  personId: number;
  relationship: string;
  positionTitle: string | null;
  name: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  idType: string | null;
  /** Shown in full to holders of psp.merchant.view (spec X-04). */
  idNumber: string | null;
  phone: string | null;
  email: string | null;
}

export interface DocumentView {
  id: number;
  ownerType: "ORGANISATION" | "PERSON";
  personId: number | null;
  ownerName: string;
  documentType: string;
  documentNumber: string | null;
  mimeType: string;
  fileSizeBytes: number;
  status: string;
  statusDescription: string | null;
  uploadedBy: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CheckView {
  id: number;
  subjectType: "ORGANISATION" | "PERSON" | "DOCUMENT";
  subjectId: number;
  subjectName: string;
  provider: string;
  result: string;
  note: string | null;
  checkedBy: string | null;
  createdAt: string;
}

export interface FeatureView {
  feature: "COLLECTION" | "PAYOUT";
  status: string;
  statusDescription: string | null;
  /** False until the feature's service has the merchant: show "Waiting for sync". */
  synced: boolean;
}

export interface Actor {
  id: number;
  name: string;
  at: string;
}

export interface MerchantProfile extends Omit<MerchantSummary, "features"> {
  organisationType: string;
  taxNumber: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  statusDescription: string | null;
  kybStatusDescription: string | null;
  kybDecidedBy: Actor | null;
  createdBy: Actor | null;
  addresses: AddressView[];
  people: PersonView[];
  features: FeatureView[];
  documents: DocumentView[];
  checks: CheckView[];
}

export interface MerchantPage {
  items: MerchantSummary[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  /** Merchants per stage over the whole list, for the stat tiles. */
  totals: Record<string, number>;
}

/** Table column → the API field it sorts by (contract → Onboarding). */
export const MERCHANT_SORT_FIELDS = {
  merchant: "trading_name",
  stage: "stage",
  created: "created_at",
} as const;

export interface MerchantListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  search?: string;
  stage?: string;
  kybStatus?: string;
  countryCode?: string;
  /** `COLLECTION` or `PAYOUT`: merchants with that feature, whatever its status. */
  feature?: string;
  /** EAT days, inclusive. */
  fromDay?: string;
  toDay?: string;
}

export interface BoardColumn {
  stage: string;
  total: number;
  items: MerchantSummary[];
}

/** The onboarding stages in board order (spec ONB-01). */
export const STAGE_ORDER = [
  "CAPTURED",
  "KYB_IN_REVIEW",
  "KYB_REJECTED",
  "APPROVED",
  "CONFIGURING",
  "LIVE",
] as const;

export const STAGE_LOOKS: StatusLooks = {
  CAPTURED: { label: "Captured", tone: "neutral" },
  KYB_IN_REVIEW: { label: "KYB in review", tone: "warning" },
  KYB_REJECTED: { label: "KYB rejected", tone: "danger" },
  APPROVED: { label: "Approved", tone: "info" },
  CONFIGURING: { label: "Configuring", tone: "info" },
  LIVE: { label: "Live", tone: "success" },
};

export const KYB_LOOKS: StatusLooks = {
  PENDING: { label: "KYB pending", tone: "warning" },
  ACTIVE: { label: "KYB approved", tone: "success" },
  REJECTED: { label: "KYB rejected", tone: "danger" },
};

export const EFFECTIVE_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  PENDING: { label: "Pending", tone: "neutral" },
  KYB_PENDING: { label: "KYB pending", tone: "warning" },
  SUSPENDED: { label: "Suspended", tone: "danger" },
  CLOSED: { label: "Closed", tone: "neutral" },
};

export const DOCUMENT_LOOKS: StatusLooks = {
  UPLOADED: { label: "To review", tone: "warning" },
  ACCEPTED: { label: "Accepted", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
};

export const CHECK_LOOKS: StatusLooks = {
  PASS: { label: "Pass", tone: "success" },
  REVIEW: { label: "Review", tone: "warning" },
  FAIL: { label: "Fail", tone: "danger" },
  ERROR: { label: "Error", tone: "danger" },
};

export const FEATURE_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  SUSPENDED: { label: "Suspended", tone: "danger" },
};

export const FEATURE_NAMES: Record<string, string> = {
  COLLECTION: "Collection",
  PAYOUT: "Payout",
};

/** The files onboarding takes (contract → Onboarding): PDF, JPEG or PNG, at most 10 MB. */
export const DOCUMENT_FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** The name an option list gives a code, or the code itself. */
export const optionName = (options: readonly Option[], code: string | null) =>
  code ? (options.find((option) => option.code === code)?.name ?? code) : "—";
