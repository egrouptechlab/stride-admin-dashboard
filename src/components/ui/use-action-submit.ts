"use client";
import { useState } from "react";

type Result = {
  success: boolean;
  message: string;
  resultCode?: number;
  fieldErrors?: Record<string, string>;
};

/**
 * Busy/error state for a dialog whose submit calls one Server Action: shows
 * the action's message on failure and hands the success message to `onDone`.
 * Without a `successMessage`, `onDone` gets the action's own message (for an outcome the caller
 * can't know ahead, such as a refund still waiting on the provider).
 * `fieldErrors` holds messages for single fields, keyed by the form's field names.
 * `onStale` runs when the record changed since the form read it (409), so the page can load the
 * fresh version while the message says what happened (spec rule 13).
 * A rejected action (network drop, server error) becomes a generic error, so
 * `busy` always resets.
 */
export function useActionSubmit(
  onDone: (message: string) => void,
  options: { onStale?: () => void } = {}
) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  async function run(action: Promise<Result>, successMessage?: string) {
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      const response = await action;
      if (response.success) onDone(successMessage ?? response.message);
      else {
        setError(response.message);
        setFieldErrors(response.fieldErrors ?? {});
        if (response.resultCode === 409) options.onStale?.();
      }
    } catch {
      setError("Could not save this change. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    error,
    fieldErrors,
    run,
    clearError: () => {
      setError("");
      setFieldErrors({});
    },
  };
}
