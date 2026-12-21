import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PAGE_SIZES } from "@/components/data-table/page-sizes";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { textParam } from "@/lib/url-params";
import { isCurrencyCode } from "@/features/finance/service/model";
import { WalletsNotice } from "@/features/finance/wallets/components/wallets-notice";
import { walletsApi } from "@/features/finance/wallets/api";
import {
  MAX_DEPARTMENT_ID,
  MAX_PURPOSE_CODE,
  WALLET_STATUSES,
  type WalletBalance,
} from "@/features/finance/wallets/model";
import { WalletRegister } from "@/features/finance/wallets/components/wallet-register";

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Department wallets: each department's budget of Stride's own money, with what it can still
 * spend. Anyone who can read the ledger sees the list; Finance opens and manages wallets
 * (`psp.platform.approve`). Finance itself decides who may use wallets, from Identity's signed grants.
 */
export default async function WalletsPage({ searchParams }: PageProps<"/finance/wallets">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const search = await searchParams;
  const status = WALLET_STATUSES.find((value) => value === first(search.status));
  const page = Math.max(1, Number.parseInt(first(search.page) ?? "1", 10) || 1);
  const size = Number(first(search.size));
  const pageSize = PAGE_SIZES.find((value) => value === size) ?? 25;

  const department = textParam(search.department, MAX_DEPARTMENT_ID)?.trim() || undefined;
  const purpose = textParam(search.purpose, MAX_PURPOSE_CODE)?.trim() || undefined;
  const code = textParam(search.currency, 3) ?? "";
  const currency = isCurrencyCode(code) ? code : undefined;

  const api = await walletsApi();
  const wallets = await api.list({
    status,
    ownerId: department,
    purposeCode: purpose,
    currency,
    page,
    pageSize,
  });
  // A page holds at most 100 wallets; each balance is its own read, so one failing leaves a dash.
  const balances: Record<string, WalletBalance | undefined> = {};
  if (wallets.ok)
    await Promise.all(
      wallets.data.records.map(async (wallet) => {
        const balance = await api.balance(wallet.walletId);
        if (balance.ok) balances[wallet.walletId] = balance.data;
      })
    );
  return (
    <>
      <PageHeading title="Wallets" section="Finance" />
      {wallets.ok ? (
        <WalletRegister
          data={wallets.data}
          balances={balances}
          filters={{ status, department, purpose, currency, page, pageSize }}
          can={{ open: hasPermission(session.grants, PERMISSIONS.platformApprove) }}
        />
      ) : (
        <WalletsNotice error={wallets.error} />
      )}
    </>
  );
}
