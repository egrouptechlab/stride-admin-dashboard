import { describe, expect, it } from "vitest";
import { Inbox } from "lucide-react";
import { splitAttention, topBy, type AttentionItem } from "./attention";

// The dashboards' "needs attention" list: what waits for someone comes first, failures before
// queues; anything clear folds into one closing line rather than a row of zeros.

const item = (
  id: string,
  waiting: boolean,
  tone: AttentionItem["tone"] = "warning"
): AttentionItem => ({
  id,
  label: id,
  href: `/${id}`,
  icon: Inbox,
  value: waiting ? 1 : 0,
  waiting,
  tone,
});

describe("splitAttention", () => {
  it("lists what waits, failures first, and folds the rest away", () => {
    const { waiting, clear } = splitAttention([
      item("adjustments", true),
      item("holds", false),
      item("breaks", true, "danger"),
      item("transit", true),
    ]);
    expect(waiting.map((row) => row.id)).toEqual(["breaks", "adjustments", "transit"]);
    expect(clear.map((row) => row.id)).toEqual(["holds"]);
  });

  it("is all clear when nothing waits", () => {
    const { waiting, clear } = splitAttention([item("a", false), item("b", false)]);
    expect(waiting).toEqual([]);
    expect(clear.map((row) => row.id)).toEqual(["a", "b"]);
  });
});

describe("topBy", () => {
  it("picks the row with the most, and none when every row has nothing", () => {
    const rows = [
      { name: "Pwani Water", dead: 1 },
      { name: "Baraka Hardware", dead: 3 },
      { name: "Acme Traders", dead: 3 },
    ];
    expect(topBy(rows, (row) => row.dead)?.name).toBe("Baraka Hardware");
    expect(topBy([{ name: "Quiet", dead: 0 }], (row) => row.dead)).toBeUndefined();
    expect(topBy([], (row: { dead: number }) => row.dead)).toBeUndefined();
  });
});
