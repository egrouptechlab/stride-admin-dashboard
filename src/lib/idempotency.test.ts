import { describe, expect, it } from "vitest";
import { submissionKey } from "./idempotency";

describe("submissionKey", () => {
  it("starts a submission with a fresh key", () => {
    const first = submissionKey(null, { reason: "Duplicate" });
    expect(first.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("reuses the key when the same submission is retried, so it has one effect", () => {
    const first = submissionKey(null, { reason: "Duplicate", amount: "12500" });
    const retry = submissionKey(first, { amount: "12500", reason: "Duplicate" });
    expect(retry.key).toBe(first.key);
  });

  it("uses a new key once the form changed, so the BFF doesn't see a conflict", () => {
    const first = submissionKey(null, { reason: "Duplicate" });
    const edited = submissionKey(first, { reason: "Duplicate payment" });
    expect(edited.key).not.toBe(first.key);
  });
});
