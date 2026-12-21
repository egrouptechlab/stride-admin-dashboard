import { WalletsNotice } from "../../wallets/components/wallets-notice";
import type { ServiceError } from "../model";
import { ReportProblem } from "./cells";

/** Why a wallet report didn't load; a 404 is Finance with wallets switched off, said in plain words. */
export function WalletReportProblem({
  error,
  onRetry,
}: {
  error: ServiceError | string;
  onRetry: () => void;
}) {
  return typeof error !== "string" && error.status === 404 ? (
    <WalletsNotice error={error} />
  ) : (
    <ReportProblem error={error} onRetry={onRetry} />
  );
}
