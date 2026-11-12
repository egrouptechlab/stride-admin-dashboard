import { describe, expect, it } from "vitest";
import { groupReference, notPostedFor, parseReference } from "./reference";

describe("reference codes as typed (spec COL-02, contract → Collections)", () => {
  it("strips spaces, dashes and non-breaking spaces before checking", () => {
    expect(parseReference(" 482 913-859 ")).toEqual({ ok: true, code: "482913859" });
    expect(parseReference("482 913 859")).toEqual({ ok: true, code: "482913859" });
  });

  it("takes 6 to 12 digits, first digit not zero, as the database allows", () => {
    for (const code of ["482918", "55120497", "482913859", "12345678906", "827346190430"])
      expect(parseReference(code)).toEqual({ ok: true, code });
    expect(parseReference("48291")).toMatchObject({ ok: false });
    expect(parseReference("8273461904301")).toMatchObject({ ok: false });
    expect(parseReference("0482913859")).toMatchObject({ ok: false });
  });

  it("refuses letters and other characters rather than dropping them", () => {
    expect(parseReference("48291385A")).toMatchObject({ ok: false });
    expect(parseReference("482.913.859")).toMatchObject({ ok: false });
    expect(parseReference("")).toEqual({ ok: false, message: "Enter the reference code" });
  });

  it("refuses a code failing the Damm check: any single wrong digit or swapped neighbours", () => {
    const valid = "482913859";
    for (let i = 0; i < valid.length; i++)
      for (const digit of "0123456789") {
        if (digit === valid[i] || (i === 0 && digit === "0")) continue;
        const typo = valid.slice(0, i) + digit + valid.slice(i + 1);
        expect(parseReference(typo), typo).toEqual({ ok: false, message: "Invalid reference" });
      }
    for (let i = 0; i < valid.length - 1; i++) {
      if (valid[i] === valid[i + 1] || (i === 0 && valid[1] === "0")) continue;
      const swapped = valid.slice(0, i) + valid[i + 1] + valid[i] + valid.slice(i + 2);
      expect(parseReference(swapped), swapped).toEqual({ ok: false, message: "Invalid reference" });
    }
  });

  it("says what's wrong with the shape before mentioning the check digit", () => {
    expect(parseReference("12345")).toEqual({
      ok: false,
      message: "A reference code has 6 to 12 digits and doesn't start with 0",
    });
  });
});

describe("grouping for reading", () => {
  it("groups digits in threes from the left", () => {
    expect(groupReference("482913859")).toBe("482 913 859");
    expect(groupReference("12345678906")).toBe("123 456 789 06");
    expect(groupReference("482918")).toBe("482 918");
  });
});

describe("not yet posted (spec COL-01)", () => {
  const now = new Date("2026-11-12T10:00:00Z");

  it("is null once the payment has a ledger entry", () => {
    expect(notPostedFor({ ledgerEntryId: 5001, receivedAt: "2026-11-12T09:00:00Z" }, now)).toBe(
      null
    );
  });

  it("gives the age since the payment was received, in the largest sensible unit", () => {
    const age = (receivedAt: string) => notPostedFor({ ledgerEntryId: null, receivedAt }, now);
    expect(age("2026-11-12T09:59:30Z")).toBe("under a minute");
    expect(age("2026-11-12T09:15:00Z")).toBe("45 min");
    expect(age("2026-11-12T07:00:00Z")).toBe("3 h");
    expect(age("2026-11-10T09:00:00Z")).toBe("2 days");
    expect(age("2026-11-11T09:00:00Z")).toBe("1 day");
  });
});
