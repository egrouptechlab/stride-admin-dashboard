/**
 * The PSP's permission codes and platform roles (staff and merchant), from the spec's "Users, roles and permissions"
 * (docs/psp-api-contract.md → Permission codes). Roles are platform-defined: the portal reads
 * them, it never creates or edits one. The mock BFF seeds identity from this list.
 */

export const PERMISSIONS = {
  merchantView: "psp.merchant.view",
  merchantEdit: "psp.merchant.edit",
  kybReview: "psp.kyb.review",
  kybApprove: "psp.kyb.approve",
  featureManage: "psp.feature.manage",
  collectionView: "psp.collection.view",
  suspenseWork: "psp.suspense.work",
  webhookResend: "psp.webhook.resend",
  // Decided 2026-11-12: resending every DEAD webhook of a merchant is the supervisor's (COL-05).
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
  auditView: "psp.audit.view",
  staffManage: "psp.staff.manage",
  // Decided 2026-11-12: redefining what roles can do is separate from assigning them.
  roleManage: "psp.role.manage",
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
const onboardingOfficer = [P.merchantView, P.merchantEdit, P.kybReview] as const;
// Collections and finance read payouts, read-only (spec PAY-01 users; decided 2026-11-12).
const collectionsAgent = [P.collectionView, P.suspenseWork, P.webhookResend, P.payoutView] as const;
const payoutOperator = [
  P.payoutView,
  P.payoutUpload,
  P.payoutStatusQuery,
  P.beneficiaryManage,
  P.routeManage,
  P.payoutWebhookResend,
] as const;
// Finance reads payouts (spec PAY-01) and collections (spec FIN-04: both sides of a break), read-only.
const financeAnalyst = [P.ledgerView, P.reportView, P.payoutView, P.collectionView] as const;
const merchantViewer = [
  P.merchantDashboardView,
  P.merchantCollectionView,
  P.merchantPayoutView,
  P.merchantStatementView,
] as const;

export const ROLES: readonly RoleDefinition[] = [
  {
    code: "PSP_ONBOARDING_OFFICER",
    name: "Onboarding officer",
    audience: "STAFF",
    description: "Captures merchants, reviews documents, runs checks and sets up products",
    permissions: onboardingOfficer,
  },
  {
    code: "PSP_ONBOARDING_APPROVER",
    name: "Onboarding approver",
    audience: "STAFF",
    description: "Officer rights, plus KYB decisions and switching PSP features on or off",
    permissions: [...onboardingOfficer, P.kybApprove, P.featureManage],
  },
  {
    code: "PSP_COLLECTIONS_AGENT",
    name: "Collections agent",
    audience: "STAFF",
    description: "Follows payments, works suspense cases and resends webhooks",
    permissions: collectionsAgent,
  },
  {
    code: "PSP_COLLECTIONS_SUPERVISOR",
    name: "Collections supervisor",
    audience: "STAFF",
    description: "Agent rights, plus resolving suspense, providers, paybills and fee plans",
    // Merchant view to assign collection fee plans on the profile (ONB-07; decided 2026-11-12).
    permissions: [
      ...collectionsAgent,
      P.suspenseResolve,
      P.providerManage,
      P.feeManage,
      P.merchantView,
      P.webhookBulkResend,
    ],
  },
  {
    code: "PSP_PAYOUT_OPERATOR",
    name: "Payout operator",
    audience: "STAFF",
    description:
      "Follows payouts and batches, uploads files, runs status queries, manages routes and resends individual payout webhooks",
    permissions: payoutOperator,
  },
  {
    code: "PSP_PAYOUT_APPROVER",
    name: "Payout approver",
    audience: "STAFF",
    description:
      "Operator rights, plus approvals, screening reviews, enabling payouts and bulk webhook resends",
    permissions: [
      ...payoutOperator,
      P.payoutApprove,
      P.screeningReview,
      P.payoutEnable,
      P.payoutFeeManage,
      P.payoutWebhookBulkResend,
      // Merchant view to enable payouts and assign payout fee plans on the profile (ONB-08).
      P.merchantView,
    ],
  },
  {
    code: "PSP_FINANCE_ANALYST",
    name: "Finance analyst",
    audience: "STAFF",
    description: "Balances, statements, controls, reconciliation and reports",
    permissions: financeAnalyst,
  },
  {
    code: "PSP_FINANCE_CONTROLLER",
    name: "Finance controller",
    audience: "STAFF",
    description: "Analyst rights, plus adjustments, reversals and float funding",
    permissions: [...financeAnalyst, P.ledgerAdjust, P.floatFund],
  },
  {
    code: "PSP_AUDITOR",
    name: "Auditor",
    audience: "STAFF",
    description: "Reads every screen, including the audit log; changes nothing",
    permissions: [
      P.merchantView,
      P.collectionView,
      P.payoutView,
      P.ledgerView,
      P.reportView,
      P.auditView,
    ],
  },
  {
    code: "PSP_ADMIN",
    name: "PSP administrator",
    audience: "STAFF",
    description: "Creates staff accounts, assigns roles, blocks channels, reads the audit log",
    permissions: [P.staffManage, P.auditView, P.roleManage],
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
    description: "Manages the merchant's users, webhooks and API keys; can't move money",
    permissions: [
      ...merchantViewer,
      P.merchantUserManage,
      P.merchantWebhookManage,
      P.merchantApikeyManage,
      P.merchantSuspenseFlag,
    ],
  },
];

/** A readable name for each permission code, for role summaries. */
export const PERMISSION_NAMES: Readonly<Record<PermissionCode, string>> = {
  "psp.merchant.view": "View merchants",
  "psp.merchant.edit": "Edit merchants",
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
  "psp.audit.view": "View the audit log",
  "psp.staff.manage": "Manage staff accounts",
  "psp.role.manage": "Create roles and change their permissions",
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
