import { describe, expect, it } from "vitest";
import { periodLabel, presetFor } from "./dashboard-parts";

const today = "2026-12-07";

describe("the dashboards' period switch", () => {
  it("offers 3 and 90 days, as the Collections overview does", () => {
    expect(presetFor({ fromDay: "2026-12-05", toDay: today }, today)).toBe("3");
    expect(presetFor({ fromDay: "2026-09-09", toDay: today }, today)).toBe("90");
    expect(periodLabel("3", { fromDay: "2026-12-05", toDay: today })).toBe("Last 3 days");
    expect(periodLabel("90", { fromDay: "2026-09-09", toDay: today })).toBe("Last 90 days");
  });

  it("keeps today, 7 and 30 days, and calls anything else custom", () => {
    expect(presetFor({ fromDay: today, toDay: today }, today)).toBe("today");
    expect(presetFor({ fromDay: "2026-12-01", toDay: today }, today)).toBe("7");
    expect(presetFor({ fromDay: "2026-11-08", toDay: today }, today)).toBe("30");
    expect(presetFor({ fromDay: "2026-12-02", toDay: today }, today)).toBe("custom");
  });
});
