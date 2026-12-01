"use client";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { setCountryEnabledAction, setCurrencyDeletedAction } from "../actions";
import { useConfigService } from "./config-service";

/** A country or currency whose switch is being flipped. */
export interface ReferenceTarget {
  kind: "country" | "currency";
  id: number;
  name: string;
  /** Enabled (country) or in use (currency). */
  on: boolean;
}

/** The switch's words: "Disable" a country, "Take out of use" a currency, and back. */
export function referenceLabel(kind: ReferenceTarget["kind"], on: boolean): string {
  if (kind === "country") return on ? "Disable" : "Enable";
  return on ? "Take out of use" : "Put back in use";
}

/**
 * Switches a country's collections on or off, or takes a currency out of use (the service keeps
 * currencies by soft deletion), after a confirmation that says what changes. Opened from a row's
 * ⋮ menu.
 */
export function ReferenceToggleDialog({
  target,
  onClose,
  onDone,
}: {
  target: ReferenceTarget | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const config = useConfigService();
  const { kind = "country", id = 0, name = "", on = false } = target ?? {};
  const country = kind === "country";
  const label = referenceLabel(kind, on);
  return (
    <ConfirmActionDialog
      open={target !== null}
      onClose={onClose}
      question={`${label} ${name}?`}
      effect={
        country
          ? on
            ? `${config.payout ? "Payouts are" : "Collection is"} switched off for this country, and new merchant profiles in it are refused.`
            : `${config.payout ? "Payouts are" : "Collection is"} switched on for this country. Its codes and dial code stay as they are.`
          : config.payout
            ? on
              ? "New fee plans can't use this currency. Existing plans keep it."
              : "New fee plans can use this currency again."
            : on
              ? "New paybills can't be registered in this currency. Existing plans and paybills keep it."
              : "New paybills can be registered in this currency again."
      }
      confirmLabel={label}
      successMessage={`${name}: ${label.toLowerCase()} done`}
      tone={on ? "danger" : "default"}
      onConfirm={() =>
        country
          ? setCountryEnabledAction({ ...config.tag, id, enabled: !on })
          : setCurrencyDeletedAction({ ...config.tag, id, deleted: on })
      }
      onDone={onDone}
    />
  );
}
