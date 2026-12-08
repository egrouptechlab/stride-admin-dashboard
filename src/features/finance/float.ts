/**
 * Float movements ops records from the portal, and the words for Finance's refusals.
 * Client-safe: nothing here reads the session or calls a service.
 */

export const FLOAT_MOVEMENTS = {
  funding: {
    button: "Record deposit",
    title: "Record float deposit",
    busy: "Recording…",
    hint: "Float you have already prefunded at the provider. Finance adds it to this payout float and records you as the author. It can't be undone from here.",
    done: "Float deposit recorded.",
  },
  withdrawal: {
    button: "Record withdrawal",
    title: "Record float withdrawal",
    busy: "Recording…",
    hint: "Float you have already moved out of the provider, such as a sweep to the bank. Finance takes it from this payout float and records you as the author. It can't be undone from here.",
    done: "Float withdrawal recorded.",
  },
} as const;

const REFUSALS: Readonly<Record<string, string>> = {
  INSUFFICIENT_CLEARING:
    "That is more than this paybill holds that isn't owed to refunds still on their way",
  INSUFFICIENT_FLOAT: "That is more than this float has free: some of it is held for payouts",
  ACTOR_REQUIRED: "Finance didn't receive who you are",
};

/** A refusal in plain words followed by its code; an unknown code keeps the service's message. */
export function floatRefusalMessage(code: string | undefined, fallback: string): string {
  const words = code ? REFUSALS[code] : undefined;
  if (words) return `${words} (${code})`;
  return code ? `${fallback} (${code})` : fallback;
}

/** Finance's limit on a reference leaves room for its posting-key prefix. */
export const MAX_FLOAT_REFERENCE = 150;

/** Only payout float accounts take these records; the account's owner is the payout account ID. */
export function payoutAccountIdOf(account: {
  accountType: string;
  ownerRef: string | null;
}): number | null {
  if (account.accountType !== "PAYOUT_FLOAT" || !account.ownerRef) return null;
  const id = Number(account.ownerRef);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export const SETTLEMENT = {
  button: "Record settlement",
  title: "Record paybill settlement",
  hint: "Money you have already moved out of this paybill, to a bank account or a payout float. The amount is what arrived; any fee the provider charged on top comes off the paybill as well. Finance records you as the author. It can't be undone from here.",
  done: "Paybill settlement recorded.",
} as const;

/** Only collection clearing accounts can be settled; the account's owner is the collection account ID. */
export function collectionAccountIdOf(account: {
  accountType: string;
  ownerRef: string | null;
}): number | null {
  if (account.accountType !== "COLLECTION_CLEARING" || !account.ownerRef) return null;
  const id = Number(account.ownerRef);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
