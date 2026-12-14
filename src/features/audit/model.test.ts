import { describe, expect, it } from "vitest";
import { actionLabel } from "./model";

describe("actionLabel", () => {
  it("reads an action code as a sentence, acronyms in capitals", () => {
    expect(actionLabel("API_CLIENT_REVOKED")).toBe("API client revoked");
    expect(actionLabel("MERCHANT_KYB_APPROVED")).toBe("Merchant KYB approved");
    expect(actionLabel("MERCHANT_USER_UPDATED")).toBe("Merchant user updated");
  });

  it("never says Staff", () => {
    expect(actionLabel("STAFF_CREATED")).toBe("User created");
  });
});
