import { describe, expect, it } from "vitest";
import { caseActions, reasonLabel, slaSecondsOf } from "./suspense";

const agent = { canWork: true, canResolve: false };
const supervisor = { canWork: true, canResolve: true };
const viewer = { canWork: false, canResolve: false };
const withPayment = { status: "OPEN", hasReceivedPayment: true };

describe("what each role may do with a case (spec COL-04, decided 2026-11-12)", () => {
  it("lets an agent take an open case and nothing else", () => {
    expect(caseActions(withPayment, agent)).toEqual({
      take: true,
      allocate: false,
      reverse: false,
      writeOff: false,
      waitingForSupervisor: false,
    });
  });

  it("tells an agent a case in review waits for a supervisor, without resolve buttons", () => {
    expect(caseActions({ ...withPayment, status: "IN_REVIEW" }, agent)).toEqual({
      take: false,
      allocate: false,
      reverse: false,
      writeOff: false,
      waitingForSupervisor: true,
    });
  });

  it("lets a supervisor resolve a case that is open or in review", () => {
    for (const status of ["OPEN", "IN_REVIEW"])
      expect(caseActions({ ...withPayment, status }, supervisor)).toMatchObject({
        // Supervisors resolve directly; "Take" is how agents claim work.
        take: false,
        allocate: true,
        reverse: true,
        writeOff: true,
        waitingForSupervisor: false,
      });
  });

  it("offers no allocation for a case over a raw C2B message: reverse or write off only", () => {
    expect(caseActions({ status: "OPEN", hasReceivedPayment: false }, supervisor)).toMatchObject({
      allocate: false,
      reverse: true,
      writeOff: true,
    });
  });

  it("treats closed and reversal-pending cases as final for everyone", () => {
    for (const status of ["CLOSED", "REVERSAL_PENDING"])
      expect(caseActions({ ...withPayment, status }, supervisor)).toEqual({
        take: false,
        allocate: false,
        reverse: false,
        writeOff: false,
        waitingForSupervisor: false,
      });
  });

  it("gives a read-only viewer nothing to do", () => {
    expect(Object.values(caseActions(withPayment, viewer)).some(Boolean)).toBe(false);
  });
});

describe("reason labels (decided 2026-11-12)", () => {
  it("labels the four known codes and title-cases any other", () => {
    expect(reasonLabel("UNKNOWN_REFERENCE")).toBe("Unknown reference");
    expect(reasonLabel("INVALID_CHECK_DIGIT")).toBe("Reference fails check digit");
    expect(reasonLabel("FRACTIONAL_AMOUNT")).toBe("Amount has cents");
    expect(reasonLabel("UNKNOWN_MERCHANT")).toBe("No merchant matched");
    expect(reasonLabel("AMOUNT_TOO_LARGE")).toBe("Amount too large");
  });
});

describe("SLA from the BFF's deadline", () => {
  it("is the span between creation and the deadline, never computed from a fixed value", () => {
    expect(slaSecondsOf("2026-11-11T05:00:00Z", "2026-11-12T05:00:00Z")).toBe(86_400);
    expect(slaSecondsOf("2026-11-11T05:00:00Z", null)).toBeNull();
  });
});
