import { describe, expect, it } from "vitest";
import {
  PURPOSE_CODE,
  allocationDecision,
  purposeCodeFrom,
  walletAbilities,
  walletRefusalMessage,
} from "./model";

describe("purposeCodeFrom", () => {
  it("makes the code Finance stores from what someone typed", () => {
    expect(purposeCodeFrom(" Events ")).toBe("EVENTS");
    expect(purposeCodeFrom("marketing 2027")).toBe("MARKETING_2027");
    expect(purposeCodeFrom("Team-building / offsite")).toBe("TEAM_BUILDING_OFFSITE");
  });

  it("leaves an unusable purpose invalid rather than guessing one", () => {
    expect(PURPOSE_CODE.test(purposeCodeFrom("2027"))).toBe(false);
    expect(PURPOSE_CODE.test(purposeCodeFrom(""))).toBe(false);
    expect(PURPOSE_CODE.test(purposeCodeFrom("Events"))).toBe(true);
  });
});

describe("walletAbilities", () => {
  const both = { propose: true, approve: true };

  it("lets an active wallet take allocations, payments and every status change but reactivation", () => {
    expect(walletAbilities("ACTIVE", both)).toEqual({
      allocate: true,
      giveBack: true,
      pay: true,
      suspend: true,
      activate: false,
      close: true,
    });
  });

  it("blocks new allocations and payments while suspended, but still allows a return", () => {
    expect(walletAbilities("SUSPENDED", both)).toEqual({
      allocate: false,
      giveBack: true,
      pay: false,
      suspend: false,
      activate: true,
      close: true,
    });
  });

  it("allows nothing once closed", () => {
    expect(Object.values(walletAbilities("CLOSED", both)).some(Boolean)).toBe(false);
  });

  it("gives a proposer no management and an approver no proposing", () => {
    expect(walletAbilities("ACTIVE", { propose: true, approve: false })).toMatchObject({
      allocate: true,
      pay: true,
      giveBack: false,
      suspend: false,
      close: false,
    });
    expect(walletAbilities("ACTIVE", { propose: false, approve: true })).toMatchObject({
      allocate: false,
      pay: false,
      giveBack: true,
      suspend: true,
    });
  });
});

describe("allocationDecision", () => {
  const can = { approve: true, reject: true };

  it("never lets the proposer approve their own allocation, but lets them reject it", () => {
    expect(allocationDecision({ status: "PENDING_APPROVAL", proposedBy: 7 }, 7, can)).toEqual({
      approve: false,
      reject: true,
      own: true,
    });
  });

  it("lets another approver decide a waiting allocation", () => {
    expect(allocationDecision({ status: "PENDING_APPROVAL", proposedBy: 7 }, 8, can)).toEqual({
      approve: true,
      reject: true,
      own: false,
    });
  });

  it("offers nothing on an allocation already decided", () => {
    expect(allocationDecision({ status: "APPROVED", proposedBy: 7 }, 8, can)).toEqual({
      approve: false,
      reject: false,
      own: false,
    });
  });
});

describe("walletRefusalMessage", () => {
  it("puts the code after plain words, and keeps the service's own for an unknown code", () => {
    expect(walletRefusalMessage("SAME_ACTOR", "x")).toBe(
      "You proposed this; another person must approve it. (SAME_ACTOR)"
    );
    expect(walletRefusalMessage("NEW_CODE", "Finance said no")).toBe("Finance said no (NEW_CODE)");
    expect(walletRefusalMessage(undefined, "Finance didn't answer")).toBe("Finance didn't answer");
  });
});
