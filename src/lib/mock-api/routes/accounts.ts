import type { MockStore, Person, UserAccount } from "@/types/db";

/** The named fields of a request body, or `undefined` unless every one is a string. */
export function stringFields<K extends string>(
  body: unknown,
  ...keys: K[]
): Record<K, string> | undefined {
  const fields = (body ?? {}) as Record<string, unknown>;
  return keys.every((key) => typeof fields[key] === "string")
    ? (fields as Record<K, string>)
    : undefined;
}

/** A staff account with its person: what sign-in and `/auth/me` work from. */
export interface StaffAccount {
  account: UserAccount;
  person: Person;
}

/** The account's person row. */
export const personOf = (store: MockStore, account: UserAccount) =>
  store.person.find((row) => row.id === account.person_id)!;

/** A user's full name for a view, or `<fallback> <id>` when the account is unknown. */
export function userName(store: MockStore, userId: number, fallback = "User") {
  const account = store.user_account.find((row) => row.id === userId);
  const person = account && store.person.find((row) => row.id === account.person_id);
  return person ? `${person.first_name} ${person.last_name}` : `${fallback} ${userId}`;
}

/**
 * The active staff account whose username or email matches, ignoring case. Anything else
 * (unknown, suspended, pending, a merchant's user) is "no account", so sign-in answers it
 * exactly like a wrong password and never reveals which accounts exist (spec X-01).
 */
export function findAccount(
  store: MockStore,
  identifier: string,
  statuses: readonly string[] = ["ACTIVE"]
): StaffAccount | undefined {
  const wanted = identifier.trim().toLowerCase();
  for (const account of store.user_account) {
    if (account.is_deleted || !statuses.includes(account.status) || account.user_type !== "STAFF")
      continue;
    const person = personOf(store, account);
    if (account.username === wanted || person.email === wanted) return { account, person };
  }
  return undefined;
}
