import { AlertBanner } from "@/components/ui/alert-banner";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import type { ServiceError } from "@/features/collections/service/model";

/**
 * Why wallets didn't load, in plain words where Finance's refusal has a known cause: the user isn't
 * in the Finance team in Identity (403), the session wasn't accepted (401), or wallets are off (404).
 * Anything else shows what the service answered.
 */
export function WalletsNotice({ error }: { error: ServiceError }) {
  const plain =
    error.status === 403
      ? "Finance doesn't recognise you as part of its Finance team for wallets. Ask an administrator to assign you the Finance team role in Identity."
      : error.status === 401
        ? "Your sign-in to Finance wasn't accepted. Sign in again."
        : error.status === 404
          ? "Finance has no such wallet, or wallets aren't switched on there yet."
          : null;
  if (!plain) return <ServiceErrorNotice error={error} />;
  return (
    <AlertBanner tone="warning">
      <p className="font-semibold">{plain}</p>
      <p className="text-note">
        {error.endpoint} — HTTP {error.status}
      </p>
    </AlertBanner>
  );
}
