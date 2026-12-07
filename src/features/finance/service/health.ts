import "server-only";
import { createFinanceServiceClient } from "@/lib/api/finance-service";
import { readSessionToken } from "@/lib/api/session-api";
import { createFinanceReportsApi } from "./api";
import type { LedgerHealth } from "./model";

/** finance-service works the light out again only once a minute; so does the portal. */
const REUSE_MS = 60_000;
/** The light is in every page's header: a slow service must not hold the page up for long. */
const TIMEOUT_MS = "3000";

let last: { at: number; health: LedgerHealth | null } | null = null;

/**
 * The ledger light (`GET /reports/health`) for the header, shared by everyone for a minute: it
 * is the same for every viewer (the dashboard key has no per-user view). Null when it can't be
 * read, so the light hides rather than guessing; a failure is also kept for the minute, so an
 * unreachable service doesn't slow every page.
 */
export async function ledgerHealth(now: number = Date.now()): Promise<LedgerHealth | null> {
  if (last && now - last.at < REUSE_MS) return last.health;
  const token = await readSessionToken();
  if (!token) return null;
  const client = createFinanceServiceClient({
    ...process.env,
    FINANCE_SERVICE_TIMEOUT_MS: TIMEOUT_MS,
  });
  const result = await createFinanceReportsApi(client, token)
    .health()
    .catch(() => null);
  last = { at: now, health: result?.ok ? result.data : null };
  return last.health;
}
