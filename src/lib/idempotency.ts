import { randomId } from "@/lib/random-id";

/**
 * One `Idempotency-Key` per submission (spec rule 12, contract → Idempotency): a retried
 * submission reuses its key so the BFF applies it once; a changed form is a new submission with
 * a new key, since the BFF refuses an old key with a different body (`IDEMPOTENCY_CONFLICT`).
 */
export interface Submission {
  key: string;
  /** The body the key was used for, in a stable form for comparison. */
  body: string;
}

/** Object keys sorted at every level, so `{a, b}` and `{b, a}` are the same submission. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))
      : entry
  );
}

/** The key for submitting `body`, given the previous submission from the same form (if any). */
export function submissionKey(previous: Submission | null, body: unknown): Submission {
  const text = stable(body);
  if (previous && previous.body === text) return previous;
  return { key: randomId(), body: text };
}
