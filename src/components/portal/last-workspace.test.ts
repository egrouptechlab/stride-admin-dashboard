import { describe, expect, it } from "vitest";
import { continueTarget } from "./last-workspace";
import { WORKSPACES } from "./workspaces";

const open = WORKSPACES.filter((workspace) => ["payouts", "finance"].includes(workspace.id));

describe("continueTarget", () => {
  it("offers the last workspace used while the user can still open it", () => {
    expect(continueTarget("payouts", open)?.id).toBe("payouts");
  });

  it("offers nothing for a workspace the user lost, an unknown value or no history", () => {
    expect(continueTarget("onboarding", open)).toBeUndefined();
    expect(continueTarget("<script>", open)).toBeUndefined();
    expect(continueTarget(null, open)).toBeUndefined();
  });
});
