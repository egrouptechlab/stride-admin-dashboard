/**
 * The PSP's permission codes and platform roles (staff and merchant), from the spec's "Users, roles and permissions"
 * (docs/psp-api-contract.md → Permission codes). Roles are platform-defined: the portal reads
 * them, it never creates or edits one.
 */

export const PERMISSIONS = {
  merchantView: "psp.merchant.view",
  merchantEdit: "psp.merchant.edit",
  merchantSync: "psp.merchant.sync",
  kybReview: "psp.kyb.review",
  kybApprove: "psp.kyb.approve",
  featureManage: "psp.feature.manage",
  collectionView: "psp.collection.view",
  suspenseWork: "psp.suspense.work",
  webhookResend: "psp.webhook.resend",
  // Resending every DEAD webhook of a merchant at once (COL-05); the COO's (decided 2026-11-13).
  webhookBulkResend: "psp.webhook.bulk_resend",
  suspenseResolve: "psp.suspense.resolve",
  providerManage: "psp.provider.manage",
  feeManage: "psp.fee.manage",
  payoutView: "psp.payout.view",
  payoutUpload: "psp.payout.upload",
  payoutStatusQuery: "psp.payout.status_query",
  beneficiaryManage: "psp.beneficiary.manage",
  routeManage: "psp.route.manage",
  payoutApprove: "psp.payout.approve",
  screeningReview: "psp.screening.review",
  payoutEnable: "psp.payout.enable",
  payoutFeeManage: "psp.payout.fee_manage",
  payoutWebhookResend: "psp.payout.webhook_resend",
  payoutWebhookBulkResend: "psp.payout.webhook_bulk_resend",
  ledgerView: "psp.ledger.view",
  reportView: "psp.report.view",
  ledgerAdjust: "psp.ledger.adjust",
  floatFund: "psp.float.fund",
  refundPropose: "psp.refund.propose",
  refundApprove: "psp.refund.approve",
  platformPropose: "psp.platform.propose",
  platformApprove: "psp.platform.approve",
  auditView: "psp.audit.view",
  staffManage: "psp.staff.manage",
  // Decided 2026-11-12: redefining what roles can do is separate from assigning them.
  roleManage: "psp.role.manage",
  // identity-service's own code (not psp.*): deliver countries and currencies to the services.
  referenceSync: "REFERENCE_SYNC",
  // Merchant portal (spec MER-*): held only by merchant users, per organisation.
  merchantDashboardView: "merchant.dashboard.view",
  merchantCollectionView: "merchant.collection.view",
  merchantPayoutView: "merchant.payout.view",
  merchantStatementView: "merchant.statement.view",
  merchantPayoutCreate: "merchant.payout.create",
  merchantPayoutUpload: "merchant.payout.upload",
  merchantBeneficiaryManage: "merchant.beneficiary.manage",
  merchantSuspenseFlag: "merchant.suspense.flag",
  merchantPayoutApprove: "merchant.payout.approve",
  merchantUserManage: "merchant.user.manage",
  merchantWebhookManage: "merchant.webhook.manage",
  merchantApikeyManage: "merchant.apikey.manage",
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** Who a role is for: staff of the PSP, or users of a merchant (never mixed, ONB-09). */
export type RoleAudience = "STAFF" | "MERCHANT";

export interface RoleDefinition {
  code: string;
  name: string;
  audience: RoleAudience;
  description: string;
  permissions: readonly PermissionCode[];
}

const P = PERMISSIONS;
// The platform's staff roles (decided 2026-11-13). Every staff role but the Admin reads every area;
// what each may change follows its remit. Maker-checker on payouts runs across roles (the COO
// prepares, Finance approves), and the services refuse anyone approving their own work.
const views = [P.merchantView, P.collectionView, P.payoutView, P.ledgerView, P.reportView] as const;
const businessOps = [
  P.merchantEdit,
  P.merchantSync,
  P.kybReview,
  P.kybApprove,
  P.featureManage,
  P.feeManage,
  P.payoutFeeManage,
  P.payoutEnable,
] as const;
const operations = [
  P.suspenseWork,
  P.suspenseResolve,
  P.webhookResend,
  P.webhookBulkResend,
  P.providerManage,
  P.routeManage,
  P.payoutUpload,
  P.payoutStatusQuery,
  P.beneficiaryManage,
  P.payoutWebhookResend,
  P.payoutWebhookBulkResend,
  P.refundPropose,
  P.platformPropose,
] as const;
const financeOps = [
  P.payoutApprove,
  P.screeningReview,
  P.ledgerAdjust,
  P.floatFund,
  P.refundApprove,
  // Finance also raises system payouts itself; Finance-service still refuses the proposer's own approval.
  P.platformPropose,
  P.platformApprove,
] as const;
const administration = [P.staffManage, P.roleManage, P.auditView] as const;
const merchantViewer = [
  P.merchantDashboardView,
  P.merchantCollectionView,
  P.merchantPayoutView,
  P.merchantStatementView,
] as const;

export const ROLES: readonly RoleDefinition[] = [
  {
    code: "BACKOFFICE_CEO",
    name: "CEO",
    audience: "STAFF",
    description: "Sees every area, its dashboards and reports, and the audit log; changes nothing",
    permissions: [...views, P.auditView],
  },
  {
    code: "BACKOFFICE_COO",
    name: "COO",
    audience: "STAFF",
    description:
      "Runs daily operations: suspense, webhooks, providers and paybills, routes, and preparing payouts",
    permissions: [...views, ...operations],
  },
  {
    code: "BACKOFFICE_CBO",
    name: "CBO",
    audience: "STAFF",
    description:
      "Runs the business side: merchants and KYB, PSP features, fee plans and charges, enabling payouts",
    permissions: [...views, ...businessOps],
  },
  {
    code: "BACKOFFICE_FINANCE",
    name: "Finance",
    audience: "STAFF",
    description:
      "Heads financial operations: approves payouts, reviews screening hits, posts adjustments and funds float",
    permissions: [...views, ...financeOps],
  },
  {
    code: "BACKOFFICE_SUPER_ADMIN",
    name: "Super admin",
    audience: "STAFF",
    description:
      "Can do anything on the platform; still never approves their own work or changes their own access",
    permissions: [
      ...new Set([...views, ...businessOps, ...operations, ...financeOps, ...administration]),
    ],
  },
  {
    code: "BACKOFFICE_ADMIN",
    name: "Admin",
    audience: "STAFF",
    description: "Manages users and roles and reads the audit log; never changes their own access",
    permissions: administration,
  },
  {
    code: "BACKOFFICE_PAYOUT",
    name: "Payouts",
    audience: "STAFF",
    description:
      "Prepares payouts and bulk files, manages beneficiaries and checks payout status; Finance approves",
    permissions: [...views, P.payoutUpload, P.payoutStatusQuery, P.beneficiaryManage],
  },
  {
    code: "BACKOFFICE_COLLECTIONS",
    name: "Collections",
    audience: "STAFF",
    description: "Works collection suspense and resends collection webhooks",
    permissions: [...views, P.suspenseWork, P.suspenseResolve, P.webhookResend],
  },
  {
    code: "BACKOFFICE_ONBOARDING",
    name: "Onboarding",
    audience: "STAFF",
    description: "Captures merchants and reviews their KYB; approval stays with the CBO",
    permissions: [...views, P.merchantEdit, P.merchantSync, P.kybReview],
  },
  {
    code: "MERCHANT_VIEWER",
    name: "Merchant viewer",
    audience: "MERCHANT",
    description: "Sees the merchant's dashboard, collections, payouts and statements",
    permissions: merchantViewer,
  },
  {
    code: "MERCHANT_MAKER",
    name: "Merchant maker",
    audience: "MERCHANT",
    description: "Prepares payouts and bulk files, manages beneficiaries, flags suspense",
    permissions: [
      ...merchantViewer,
      P.merchantPayoutCreate,
      P.merchantPayoutUpload,
      P.merchantBeneficiaryManage,
      P.merchantSuspenseFlag,
    ],
  },
  {
    code: "MERCHANT_CHECKER",
    name: "Merchant checker",
    audience: "MERCHANT",
    description: "Approves or rejects payouts and batches made by someone else",
    permissions: [...merchantViewer, P.merchantPayoutApprove],
  },
  {
    code: "MERCHANT_ADMIN",
    name: "Merchant administrator",
    audience: "MERCHANT",
    // Decided 2026-12-25: the admin does everything a merchant's user can, account
    // administration and payouts alike, rather than being barred from moving money.
    description: "Manages the merchant's users, webhooks, API keys and payouts",
    permissions: [
      ...merchantViewer,
      P.merchantUserManage,
      P.merchantWebhookManage,
      P.merchantApikeyManage,
      P.merchantSuspenseFlag,
      P.merchantPayoutCreate,
    ],
  },
];

/** A readable name for each permission code, for role summaries. */
export const PERMISSION_NAMES: Readonly<Record<PermissionCode, string>> = {
  "psp.merchant.view": "View merchants",
  "psp.merchant.edit": "Edit merchants",
  "psp.merchant.sync": "Resend a merchant to the services",
  "psp.kyb.review": "Review KYB documents and checks",
  "psp.kyb.approve": "Approve or reject KYB",
  "psp.feature.manage": "Switch PSP features",
  "psp.collection.view": "View collections",
  "psp.suspense.work": "Work suspense cases",
  "psp.webhook.resend": "Resend webhooks",
  "psp.webhook.bulk_resend": "Resend all of a merchant's dead webhooks",
  "psp.suspense.resolve": "Resolve suspense cases",
  "psp.provider.manage": "Manage providers and paybills",
  "psp.fee.manage": "Manage collection fee plans",
  "psp.payout.view": "View payouts",
  "psp.payout.upload": "Upload bulk payout files",
  "psp.payout.status_query": "Run payout status queries",
  "psp.beneficiary.manage": "Manage beneficiaries",
  "psp.route.manage": "Manage routes and funding accounts",
  "psp.payout.approve": "Approve payouts and batches",
  "psp.screening.review": "Review screening hits",
  "psp.payout.enable": "Enable payouts for a merchant",
  "psp.payout.fee_manage": "Manage payout fee plans",
  "psp.payout.webhook_resend": "Resend one failed or dead payout webhook",
  "psp.payout.webhook_bulk_resend": "Resend all dead payout webhooks for a merchant",
  "psp.ledger.view": "View balances and the ledger",
  "psp.report.view": "View finance reports",
  "psp.ledger.adjust": "Post adjustments and reversals",
  "psp.float.fund": "Record float funding and sweeps",
  "psp.refund.propose": "Propose refunds",
  "psp.refund.approve": "Approve refunds",
  "psp.platform.propose": "Propose platform payments",
  "psp.platform.approve": "Approve platform payments",
  "psp.audit.view": "View the audit log",
  "psp.staff.manage": "Manage users",
  "psp.role.manage": "Create roles and change their permissions",
  REFERENCE_SYNC: "Deliver countries and currencies to the services",
  "merchant.dashboard.view": "View the merchant dashboard",
  "merchant.collection.view": "View the merchant's collections",
  "merchant.payout.view": "View the merchant's payouts",
  "merchant.statement.view": "View and download statements",
  "merchant.payout.create": "Create payouts",
  "merchant.payout.upload": "Upload bulk payout files",
  "merchant.beneficiary.manage": "Manage beneficiaries",
  "merchant.suspense.flag": "Flag suspense cases as ours",
  "merchant.payout.approve": "Approve payouts and batches",
  "merchant.user.manage": "Manage the merchant's users",
  "merchant.webhook.manage": "Manage webhook URLs",
  "merchant.apikey.manage": "Manage API keys",
};

/**
 * The platform's back-office permissions, grouped into areas for display, e.g. in the role editor.
 * Every non-merchant code in {@link PERMISSIONS} lands in at least one area, so none is hidden
 * from (and unrevokable in) the editor. `REFERENCE_SYNC` is identity's own code, held by its admin
 * roles rather than the modeled `administration` set, so it joins that area here only.
 */
export const PERMISSION_AREAS: { label: string; permissions: readonly PermissionCode[] }[] = [
  { label: "Views", permissions: views },
  { label: "Business operations", permissions: businessOps },
  { label: "Operations", permissions: operations },
  { label: "Finance operations", permissions: financeOps },
  { label: "Administration", permissions: [...administration, P.referenceSync] },
];

/** The merchant portal's permissions, for showing (never editing) what a merchant role grants. */
export const MERCHANT_PERMISSION_AREAS: {
  label: string;
  permissions: readonly PermissionCode[];
}[] = [
  {
    label: "Merchant portal",
    permissions: Object.values(PERMISSIONS).filter((code) => code.startsWith("merchant.")),
  },
];
