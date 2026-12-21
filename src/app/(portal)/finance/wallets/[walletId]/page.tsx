import { notFound } from "next/navigation";
import { PAGE_SIZES, type PageSize } from "@/components/data-table/page-sizes";
import { PageHeading } from "@/components/portal/page-heading";
import { RecordHeadline } from "@/components/ui/record-headline";
import { SegmentedNav } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { formatMoney } from "@/lib/money";
import { eatToday, formatDateTime } from "@/lib/time";
import { dayParam, enumParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { PlatformPaymentQueue } from "@/features/finance/components/platform-payment-queue";
import { ProposalAvailabilityAlert } from "@/features/finance/components/proposal-availability-alert";
import { payoutLookupApi } from "@/features/payouts/service/api";
import {
  PLATFORM_PAYMENT_STATUSES,
  proposalAvailability,
} from "@/features/finance/platform-payments";
import { addDays, DEFAULT_PAGE_SIZE, periodProblem } from "@/features/finance/service/model";
import { WalletStatementView } from "@/features/finance/wallets/components/wallet-statement";
import type { WalletStatementQuery } from "@/features/finance/wallets/model";
import { walletsApi } from "@/features/finance/wallets/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { readServiceTime } from "@/features/collections/service/model";
import {
  ALLOCATION_KINDS,
  ALLOCATION_STATUS,
  WALLET_STATUS,
  WALLET_TAB_PAGE_SIZE,
  walletAbilities,
  walletTabHref,
  type Wallet,
} from "@/features/finance/wallets/model";
import {
  AllocationsPanel,
  type AllocationFilters,
} from "@/features/finance/wallets/components/allocations-panel";
import { BudgetButton } from "@/features/finance/wallets/components/budget-dialog";
import { WalletStatusControls } from "@/features/finance/wallets/components/wallet-status-controls";
import { WalletsNotice } from "@/features/finance/wallets/components/wallets-notice";

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The amount's digits without its currency code, for the headline's large figure. */
const figure = (amount: string, currency: string) =>
  formatMoney(amount, currency).replace(`${currency} `, "");

/**
 * One department wallet: what it can still spend and what is reserved, its allocations and its
 * payments. Allocations and payments are proposed by one person and approved by another; Finance
 * manages the wallet (open, suspend, close) and takes back unspent budget.
 */
export default async function WalletPage({
  params,
  searchParams,
}: PageProps<"/finance/wallets/[walletId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const { walletId } = await params;
  const search = await searchParams;
  const tabParam = first(search.tab);
  const tab = tabParam === "payments" || tabParam === "statement" ? tabParam : "allocations";
  const status =
    PLATFORM_PAYMENT_STATUSES.find((value) => value === first(search.status)) ?? "PENDING_APPROVAL";

  const paging = {
    page: Math.max(1, Number.parseInt(first(search.page) ?? "1", 10) || 1),
    pageSize:
      PAGE_SIZES.find((value) => value === Number(first(search.size))) ?? WALLET_TAB_PAGE_SIZE,
  };

  const api = await walletsApi();
  const [wallet, balance] = await Promise.all([api.wallet(walletId), api.balance(walletId)]);
  if (!wallet.ok)
    return (
      <>
        <PageHeading title="Wallet" section="Finance / Wallets" />
        <WalletsNotice error={wallet.error} />
      </>
    );
  const record = wallet.data;
  const can = {
    propose: hasPermission(session.grants, PERMISSIONS.platformPropose),
    approve: hasPermission(session.grants, PERMISSIONS.platformApprove),
  };
  const opened = readServiceTime(record.createdAt);
  const ability = walletAbilities(record.status, can);
  const tone = WALLET_STATUS[record.status] ?? { label: record.status, tone: "neutral" as const };

  return (
    <>
      <PageHeading title={record.displayName} section="Finance / Wallets" />
      <div className="flex flex-col gap-5">
        <RecordHeadline
          kind="Department wallet · Available budget"
          reference={record.walletId}
          currency={record.currency}
          amount={balance.ok ? figure(balance.data.available, record.currency) : "—"}
          status={<StatusBadge tone={tone.tone}>{tone.label}</StatusBadge>}
          message={
            record.statusDescription
              ? `${tone.label}: ${record.statusDescription}`
              : balance.ok
                ? null
                : "The balance could not be read. Refresh to try again."
          }
          facts={[
            { label: "Department", value: record.ownerId },
            { label: "Purpose", value: record.purposeCode, mono: true },
            {
              label: "Reserved for payments",
              value: balance.ok ? formatMoney(balance.data.reserved, record.currency) : "—",
            },
            { label: "Currency", value: record.currency, mono: true },
            { label: "Opened", value: opened ? formatDateTime(opened) : "—" },
          ]}
          actions={
            <>
              {ability.allocate && <BudgetButton movement="allocate" wallet={record} />}
              {ability.giveBack && (
                <BudgetButton
                  movement="return"
                  wallet={record}
                  available={balance.ok ? balance.data.available : undefined}
                />
              )}
              <WalletStatusControls
                walletId={record.walletId}
                name={record.displayName}
                allowed={{
                  suspend: ability.suspend,
                  activate: ability.activate,
                  close: ability.close,
                }}
              />
            </>
          }
        />
        <SegmentedNav
          label="Wallet sections"
          items={[
            {
              href: walletTabHref(record.walletId, "allocations"),
              label: "Allocations",
              current: tab === "allocations",
            },
            {
              href: walletTabHref(record.walletId, "payments"),
              label: "Payments",
              current: tab === "payments",
            },
            {
              href: walletTabHref(record.walletId, "statement"),
              label: "Statement",
              current: tab === "statement",
            },
          ]}
        />
        {tab === "allocations" ? (
          <Allocations
            walletId={record.walletId}
            record={record}
            filters={{
              ...paging,
              kind: enumParam(search.kind, Object.keys(ALLOCATION_KINDS)),
              status: enumParam(search.status, Object.keys(ALLOCATION_STATUS)),
            }}
            selfId={session.user.id}
            can={can}
          />
        ) : tab === "statement" ? (
          <Statement
            walletId={record.walletId}
            from={first(search.from)}
            to={first(search.to)}
            selfId={session.user.id}
            canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
          />
        ) : (
          <Payments
            record={record}
            status={status}
            paging={paging}
            selfId={session.user.id}
            can={can}
            canPay={ability.pay}
          />
        )}
      </div>
    </>
  );
}

async function Allocations({
  walletId,
  record,
  filters,
  selfId,
  can,
}: {
  walletId: string;
  record: Wallet;
  filters: AllocationFilters;
  selfId: number;
  can: { propose: boolean; approve: boolean };
}) {
  const allocations = await (await walletsApi()).allocations(walletId, filters);
  if (!allocations.ok) return <WalletsNotice error={allocations.error} />;
  return (
    <AllocationsPanel
      wallet={record}
      data={allocations.data}
      filters={filters}
      selfId={selfId}
      can={{ approve: can.approve, reject: can.approve || can.propose }}
    />
  );
}

/** The last 30 EAT days unless the URL names a period the service accepts. */
async function Statement({
  walletId,
  from,
  to,
  selfId,
  canExport,
}: {
  walletId: string;
  from: string | undefined;
  to: string | undefined;
  selfId: number;
  canExport: boolean;
}) {
  const today = eatToday();
  const toDay = dayParam(to) ?? today;
  const asked = { fromDay: dayParam(from) ?? addDays(toDay, -29), toDay };
  const period = periodProblem(asked) ? { fromDay: addDays(today, -29), toDay: today } : asked;
  const query: WalletStatementQuery = { walletId, ...period, page: 1, pageSize: DEFAULT_PAGE_SIZE };
  const result = await (await walletsApi()).statement(query);
  return (
    <WalletStatementView
      initial={result.ok ? result.data : null}
      initialError={result.ok ? null : result.error}
      initialQuery={query}
      selfId={selfId}
      canExport={canExport}
    />
  );
}

async function Payments({
  record,
  status,
  paging,
  selfId,
  can,
  canPay,
}: {
  record: Wallet;
  status: string;
  paging: { page: number; pageSize: PageSize };
  selfId: number;
  can: { propose: boolean; approve: boolean };
  canPay: boolean;
}) {
  const [payments, float, sources] = await Promise.all([
    (await walletsApi()).payments(record.walletId, { status, ...paging }),
    financeReportsApi().then((api) => api.float()),
    payoutLookupApi().then((api) => api.systemAccounts()),
  ]);
  if (!payments.ok) return <ServiceErrorNotice error={payments.error} />;
  const { floats, unavailable } = proposalAvailability(
    float.ok ? { ok: true, floatAccounts: float.data.floatAccounts } : float,
    sources
  );
  return (
    <>
      {canPay && unavailable && (
        <ProposalAvailabilityAlert
          message={unavailable.message}
          details={unavailable.details}
          messageId="wallet-payment-proposal-availability"
          tone={unavailable.tone}
        />
      )}
      <PlatformPaymentQueue
        initial={payments.data.records}
        status={status}
        paging={{ ...paging, totalItems: payments.data.totalRecords }}
        floats={floats}
        proposalUnavailableReason={canPay ? unavailable?.message : undefined}
        selfId={selfId}
        can={{ approve: can.approve, reject: can.approve || can.propose, propose: canPay }}
        wallet={{ walletId: record.walletId, currency: record.currency, name: record.displayName }}
      />
    </>
  );
}
