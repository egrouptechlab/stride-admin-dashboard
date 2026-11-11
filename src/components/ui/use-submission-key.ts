"use client";
import { useRef } from "react";
import { submissionKey, type Submission } from "@/lib/idempotency";

/**
 * The idempotency key for a form's submissions: `keyFor(body)` returns the same key when the same
 * body is retried and a new one once it changed. Mount the form per dialog open, so every open
 * starts a new submission.
 */
export function useSubmissionKey() {
  const last = useRef<Submission | null>(null);
  return {
    keyFor(body: unknown): string {
      last.current = submissionKey(last.current, body);
      return last.current.key;
    },
  };
}
