import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sortedBy } from "./core";

type Row = { id: number; name: string; amount: string; at: string };
const rows: Row[] = [
  { id: 1, name: "b", amount: "900", at: "2026-11-02" },
  { id: 2, name: "a", amount: "12000", at: "2026-11-01" },
  { id: 3, name: "c", amount: "50", at: "2026-11-03" },
];
const fields = {
  name: (row: Row) => row.name,
  amount: (row: Row) => BigInt(row.amount),
  created_at: (row: Row) => row.at,
};
const query = (sort?: string) => new URLSearchParams(sort ? { sort } : {});
const ids = (sorted: Row[] | undefined) => sorted?.map((row) => row.id);

describe("list sorting in the mock BFF (contract → Lists)", () => {
  it("keeps the list's default order when no sort is sent", () => {
    expect(ids(sortedBy(rows, query(), fields, (a, b) => b.id - a.id))).toEqual([3, 2, 1]);
  });

  it("sorts by a listed field either way, money as whole numbers rather than text", () => {
    expect(ids(sortedBy(rows, query("amount:asc"), fields, () => 0))).toEqual([3, 1, 2]);
    expect(ids(sortedBy(rows, query("amount:desc"), fields, () => 0))).toEqual([2, 1, 3]);
    expect(ids(sortedBy(rows, query("name:asc"), fields, () => 0))).toEqual([2, 1, 3]);
  });

  it("refuses a field the list doesn't sort by, or a malformed sort", () => {
    expect(sortedBy(rows, query("payer:asc"), fields, () => 0)).toBeUndefined();
    expect(sortedBy(rows, query("name:up"), fields, () => 0)).toBeUndefined();
  });
});
