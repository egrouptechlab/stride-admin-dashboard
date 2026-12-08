import { describe, expect, it } from "vitest";
import {
  eatDayToUtcRange,
  eatGreeting,
  eatToday,
  eatToNairobiServiceTime,
  eatToServiceTime,
  formatDateTime,
  formatEatDate,
  formatEatLongDate,
  slaState,
} from "./time";

describe("formatDateTime", () => {
  it("shows a UTC instant in East Africa Time with the zone", () => {
    expect(formatDateTime("2026-11-11T11:05:00Z")).toBe("11 Nov 2026, 14:05 EAT");
  });

  it("moves to the next day when EAT has passed midnight", () => {
    expect(formatDateTime("2026-12-31T22:30:00.000Z")).toBe("01 Jan 2027, 01:30 EAT");
  });

  it("shows a dash for a value it can't read", () => {
    expect(formatDateTime("not a time")).toBe("—");
  });
});

describe("eatDayToUtcRange", () => {
  it("turns one EAT day into a UTC range, end exclusive", () => {
    expect(eatDayToUtcRange("2026-11-11")).toEqual({
      from: "2026-11-10T21:00:00.000Z",
      to: "2026-11-11T21:00:00.000Z",
    });
  });

  it("covers every day of a multi-day range", () => {
    expect(eatDayToUtcRange("2026-11-01", "2026-11-30")).toEqual({
      from: "2026-10-31T21:00:00.000Z",
      to: "2026-11-30T21:00:00.000Z",
    });
  });

  it("refuses a range that ends before it starts, or a malformed day", () => {
    expect(() => eatDayToUtcRange("2026-11-30", "2026-11-01")).toThrow();
    expect(() => eatDayToUtcRange("2026-02-30")).toThrow();
    expect(() => eatDayToUtcRange("11/11/2026")).toThrow();
  });
});

describe("eatToday", () => {
  it("is the EAT calendar day, which starts three hours before UTC's", () => {
    expect(eatToday(new Date("2026-11-11T20:59:00Z"))).toBe("2026-11-11");
    expect(eatToday(new Date("2026-11-11T21:00:00Z"))).toBe("2026-11-12");
  });
});

describe("formatEatDate", () => {
  it("shows the EAT calendar day whatever the runtime's zone (rule 8)", () => {
    // 1 Jan 2027 00:00 EAT is 31 Dec 21:00 UTC: a fee plan starting then starts on 1 Jan.
    expect(formatEatDate("2026-12-31T21:00:00.000Z")).toBe("01 Jan 2027");
    expect(formatEatDate("2026-12-31T20:59:59.999Z")).toBe("31 Dec 2026");
    expect(formatEatDate("not a time")).toBe("—");
  });
});

describe("slaState", () => {
  const created = "2026-11-11T08:00:00Z";
  const fourHours = 4 * 3600;

  it("counts down while there is plenty of time", () => {
    expect(slaState(created, fourHours, new Date("2026-11-11T09:00:00Z"))).toEqual({
      overdue: false,
      tone: "neutral",
      label: "3 h left",
    });
  });

  it("warns in the last quarter of the SLA", () => {
    expect(slaState(created, fourHours, new Date("2026-11-11T11:30:00Z"))).toEqual({
      overdue: false,
      tone: "warning",
      label: "30 min left",
    });
  });

  it("flags a case past its deadline", () => {
    expect(slaState(created, fourHours, new Date("2026-11-11T14:00:00Z"))).toEqual({
      overdue: true,
      tone: "danger",
      label: "Overdue 2 h",
    });
  });

  it("uses days for long spans", () => {
    expect(slaState(created, 3600, new Date("2026-11-14T09:00:00Z")).label).toBe("Overdue 3 d");
  });
});

describe("eatGreeting and formatEatLongDate", () => {
  it("greets by the hour in East Africa Time, not the server's zone", () => {
    expect(eatGreeting(new Date("2026-11-11T05:59:00Z"))).toBe("Good morning");
    expect(eatGreeting(new Date("2026-11-11T09:00:00Z"))).toBe("Good afternoon");
    expect(eatGreeting(new Date("2026-11-11T14:00:00Z"))).toBe("Good evening");
    expect(eatGreeting(new Date("2026-11-11T22:30:00Z"))).toBe("Good morning");
  });

  it("writes today's EAT date in full", () => {
    expect(formatEatLongDate(new Date("2026-11-11T21:30:00Z"))).toBe("Thursday, 12 Nov 2026");
  });
});

describe("eatToNairobiServiceTime", () => {
  it("sends EAT wall-clock time unconverted, with seconds, across midnight", () => {
    expect(eatToNairobiServiceTime("2026-12-09T01:30")).toBe("2026-12-09T01:30:00");
  });
});

describe("eatToServiceTime", () => {
  it("sends EAT wall-clock time as UTC, across midnight", () => {
    expect(eatToServiceTime("2026-12-09T01:30")).toBe("2026-12-08T22:30:00");
  });
});
