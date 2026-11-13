import { describe, expect, it } from "vitest";
import { beneficiaryProblems, canNameEnquiry, type BeneficiaryInput } from "./beneficiaries";

const blank: BeneficiaryInput = {
  destinationType: "",
  displayName: "",
  phoneNumber: "",
  mobileProvider: "",
  bankCode: "",
  accountNumber: "",
  businessShortcode: "",
  businessAccountRef: "",
};
const keys = (input: Partial<BeneficiaryInput>) =>
  Object.keys(beneficiaryProblems({ ...blank, ...input })).sort();

describe("beneficiary fields by destination type (PAY-06, ck_ben_fields)", () => {
  it("asks only for the fields the type needs", () => {
    expect(keys({ destinationType: "MOBILE_MONEY", displayName: "Wanjiku" })).toEqual([
      "mobileProvider",
      "phoneNumber",
    ]);
    expect(keys({ destinationType: "PESALINK_PHONE", displayName: "Peter" })).toEqual([
      "phoneNumber",
    ]);
    expect(keys({ destinationType: "BANK_ACCOUNT", displayName: "Kilimo" })).toEqual([
      "accountNumber",
      "bankCode",
    ]);
    expect(keys({ destinationType: "TILL", displayName: "Cafe" })).toEqual(["businessShortcode"]);
    expect(keys({ destinationType: "PAYBILL", displayName: "KPLC" })).toEqual([
      "businessAccountRef",
      "businessShortcode",
    ]);
    expect(keys({ destinationType: "CASH" })).toEqual(["destinationType"]);
  });

  it("checks each field's shape, not whether the account exists", () => {
    expect(
      keys({
        destinationType: "MOBILE_MONEY",
        displayName: "W",
        phoneNumber: "0711223344",
        mobileProvider: "SAFKE",
      })
    ).toEqual(["displayName"]);
    expect(
      keys({
        destinationType: "MOBILE_MONEY",
        displayName: "Wanjiku",
        phoneNumber: "12345",
        mobileProvider: "SAFKE",
      })
    ).toEqual(["phoneNumber"]);
    expect(
      keys({
        destinationType: "BANK_ACCOUNT",
        displayName: "Kilimo",
        bankCode: "68",
        accountNumber: "12 34",
      })
    ).toEqual(["accountNumber"]);
    expect(
      keys({
        destinationType: "BANK_ACCOUNT",
        displayName: "Kilimo",
        bankCode: "68",
        accountNumber: "0123 456789",
      })
    ).toEqual([]);
    expect(
      keys({
        destinationType: "PAYBILL",
        displayName: "KPLC",
        businessShortcode: "88",
        businessAccountRef: "0042",
      })
    ).toEqual(["businessShortcode"]);
    expect(
      keys({ destinationType: "TILL", displayName: "Cafe", businessShortcode: "5512345" })
    ).toEqual([]);
  });

  it("knows which types a name enquiry can verify", () => {
    expect(["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE"].every(canNameEnquiry)).toBe(true);
    expect(["TILL", "PAYBILL"].some(canNameEnquiry)).toBe(false);
  });
});
