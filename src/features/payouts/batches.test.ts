import { describe, expect, it } from "vitest";
import { rowErrorsCsv } from "./model";

describe("row-error download (PAY-02)", () => {
  it("is built from the BFF's errors, with a header and safe quoting", () => {
    expect(
      rowErrorsCsv([
        {
          row: 2,
          field: "phone_number",
          code: "INVALID_PHONE",
          message: "Not a Kenyan mobile number",
        },
        {
          row: 4,
          field: "amount",
          code: "OVER_LIMIT",
          message: 'Over the "per payout" limit, see settings',
        },
      ])
    ).toBe(
      [
        "row,field,code,message",
        '"2","phone_number","INVALID_PHONE","Not a Kenyan mobile number"',
        '"4","amount","OVER_LIMIT","Over the ""per payout"" limit, see settings"',
      ].join("\n")
    );
    expect(rowErrorsCsv([])).toBe("row,field,code,message");
  });
});
