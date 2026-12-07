import { describe, expect, it } from "vitest";
import { listPeriodName, listPresetFor, listPresetRange } from "./list-period";

const today = "2026-12-07";

describe("a list's period switch", () => {
  it("turns each preset into the days it covers, ending today", () => {
    expect(listPresetRange("all", today)).toEqual({ fromDay: "", toDay: "" });
    expect(listPresetRange("today", today)).toEqual({ fromDay: today, toDay: today });
    expect(listPresetRange("3", today)).toEqual({ fromDay: "2026-12-05", toDay: today });
    expect(listPresetRange("90", today)).toEqual({ fromDay: "2026-09-09", toDay: today });
  });

  it("shows the preset a range from the URL is, and custom for any other", () => {
    expect(listPresetFor({ fromDay: "", toDay: "" }, today)).toBe("all");
    expect(listPresetFor({ fromDay: "2026-12-01", toDay: today }, today)).toBe("7");
    expect(listPresetFor({ fromDay: "2026-12-01", toDay: "2026-12-06" }, today)).toBe("custom");
    // Yesterday's "last 7 days" link is a custom range today.
    expect(listPresetFor({ fromDay: "2026-11-30", toDay: "2026-12-06" }, today)).toBe("custom");
  });

  it("names what is shown", () => {
    expect(listPeriodName({ fromDay: "", toDay: "" }, today, "All payouts")).toBe("All payouts");
    expect(listPeriodName({ fromDay: "2026-11-08", toDay: today }, today, "")).toBe("Last 30 days");
    expect(listPeriodName({ fromDay: "2026-11-03", toDay: "2026-11-24" }, today, "")).toBe(
      "3 Nov 2026 – 24 Nov 2026"
    );
  });
});
