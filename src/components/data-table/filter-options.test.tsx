import { describe, expect, it } from "vitest";
import { filterOptions } from "./filter-options";

// A toolbar filter is written like a native select: an empty option that names "nothing chosen",
// then the choices. `filterOptions` reads them for the searchable dropdown.

describe("filterOptions", () => {
  it("takes the empty option as what 'nothing chosen' is called, and the rest as choices", () => {
    const paybills = [
      { id: 1, shortcode: "400200", name: "Stride Pay Collections 1" },
      { id: 4, shortcode: "500100", name: "Airtel Collections" },
    ];
    expect(
      filterOptions(
        <>
          <option value="">All paybills</option>
          {paybills.map((paybill) => (
            <option key={paybill.id} value={paybill.id}>
              {paybill.shortcode} · {paybill.name}
            </option>
          ))}
        </>
      )
    ).toEqual({
      emptyLabel: "All paybills",
      options: [
        { value: "1", label: "400200 · Stride Pay Collections 1" },
        { value: "4", label: "500100 · Airtel Collections" },
      ],
    });
  });

  it("reads options given as a plain list, and falls back to 'All' without an empty option", () => {
    expect(
      filterOptions([
        <option key="a" value="STAFF">
          Staff roles
        </option>,
        <option key="b" value="MERCHANT">
          Merchant roles
        </option>,
      ])
    ).toEqual({
      emptyLabel: "All",
      options: [
        { value: "STAFF", label: "Staff roles" },
        { value: "MERCHANT", label: "Merchant roles" },
      ],
    });
  });

  it("ignores anything that isn't an option", () => {
    expect(
      filterOptions([
        null,
        false,
        "text",
        <option key="x" value="X">
          Ex
        </option>,
      ])
    ).toEqual({
      emptyLabel: "All",
      options: [{ value: "X", label: "Ex" }],
    });
  });
});
