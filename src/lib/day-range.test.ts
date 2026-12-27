import { describe, expect, it } from "vitest";
import {
  againstName,
  customRangeProblem,
  MAX_OVERVIEW_DAYS,
  overviewPeriods,
  periodName,
  utcToday,
} from "./day-range";

const NOW = new Date("2026-11-24T10:00:00Z");

describe("utcToday", () => {
  it("reads the UTC day, not the local one", () => {
    expect(utcToday(NOW)).toBe("2026-11-24");
  });
});

describe("overviewPeriods", () => {
  it("gives today and yesterday for the today preset", () => {
    expect(overviewPeriods({ preset: "today" }, NOW)).toEqual({
      period: { fromDay: "2026-11-24", toDay: "2026-11-24" },
      previous: { fromDay: "2026-11-23", toDay: "2026-11-23" },
    });
  });

  it("gives the last 7 days and the 7 before them", () => {
    expect(overviewPeriods({ preset: "7" }, NOW)).toEqual({
      period: { fromDay: "2026-11-18", toDay: "2026-11-24" },
      previous: { fromDay: "2026-11-11", toDay: "2026-11-17" },
    });
  });

  it("gives a custom range and the same number of days before it", () => {
    expect(
      overviewPeriods({ preset: "custom", fromDay: "2026-11-01", toDay: "2026-11-10" }, NOW)
    ).toEqual({
      period: { fromDay: "2026-11-01", toDay: "2026-11-10" },
      previous: { fromDay: "2026-10-22", toDay: "2026-10-31" },
    });
  });
});

describe("customRangeProblem", () => {
  it("accepts a real range up to today", () => {
    expect(customRangeProblem({ fromDay: "2026-11-01", toDay: "2026-11-10" }, NOW)).toBeNull();
  });

  it("refuses an end before the start", () => {
    expect(customRangeProblem({ fromDay: "2026-11-10", toDay: "2026-11-01" }, NOW)).toMatch(
      /start day must come before/
    );
  });

  it("refuses a day in the future", () => {
    expect(customRangeProblem({ fromDay: "2026-11-01", toDay: "2026-12-01" }, NOW)).toMatch(
      /up to today/
    );
  });

  it("refuses a range longer than the maximum", () => {
    expect(customRangeProblem({ fromDay: "2026-01-01", toDay: "2026-11-24" }, NOW)).toMatch(
      new RegExp(`at most ${MAX_OVERVIEW_DAYS} days`)
    );
  });

  it("refuses an unreadable day", () => {
    expect(customRangeProblem({ fromDay: "not-a-day", toDay: "2026-11-24" }, NOW)).toMatch(
      /Choose a start and an end day/
    );
  });
});

describe("periodName", () => {
  it("names a preset", () => {
    expect(periodName("7", { fromDay: "2026-11-18", toDay: "2026-11-24" })).toBe("Last 7 days");
  });

  it("names a custom range", () => {
    expect(periodName("custom", { fromDay: "2026-11-03", toDay: "2026-11-24" })).toBe(
      "3 Nov – 24 Nov"
    );
  });

  it("names a one-day custom range as a single day", () => {
    expect(periodName("custom", { fromDay: "2026-11-03", toDay: "2026-11-03" })).toBe("3 Nov");
  });
});

describe("againstName", () => {
  it("says 'previous day' for a single day", () => {
    expect(againstName({ fromDay: "2026-11-24", toDay: "2026-11-24" })).toBe("previous day");
  });

  it("says the day count for a longer period", () => {
    expect(againstName({ fromDay: "2026-11-18", toDay: "2026-11-24" })).toBe("previous 7 days");
  });
});
