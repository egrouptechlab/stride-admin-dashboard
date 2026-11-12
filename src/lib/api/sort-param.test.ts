import { describe, expect, it } from "vitest";
import { sortParam } from "./list";

describe("sortParam", () => {
  const fields = { amount: "amount", created: "created_at" };
  it("maps a table column's sort to the API's field:direction", () => {
    expect(sortParam({ by: "created", order: "asc" }, fields)).toBe("created_at:asc");
    expect(sortParam({ by: "amount", order: "desc" }, fields)).toBe("amount:desc");
  });

  it("sends nothing for no sort or a column the API doesn't sort by", () => {
    expect(sortParam(undefined, fields)).toBeUndefined();
    expect(sortParam({ by: "payer", order: "asc" }, fields)).toBeUndefined();
  });
});
