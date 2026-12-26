import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const search = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("./api", () => ({ runSearch: search.run }));

import { signInAs } from "@/test/session";
import { searchAction } from "./actions";

beforeEach(() => {
  search.run.mockReset();
  search.run.mockResolvedValue([]);
  // samuel.kariuki, the auditor: every view code.
  signInAs("samuel.kariuki");
});

describe("searchAction (spec X-03)", () => {
  it("refuses an invalid reference without fanning out", async () => {
    const result = await searchAction("482913858");
    expect(result).toMatchObject({ success: true, data: { invalidReference: true, results: [] } });
    expect(search.run).not.toHaveBeenCalled();
  });

  it("sends nothing for input with nothing to search", async () => {
    expect(await searchAction("a")).toMatchObject({ success: true, data: { results: [] } });
    expect(search.run).not.toHaveBeenCalled();
  });

  it("refuses input that isn't text, or is too long", async () => {
    expect((await searchAction(7)).success).toBe(false);
    expect((await searchAction("x".repeat(101))).success).toBe(false);
    expect(search.run).not.toHaveBeenCalled();
  });

  it("detects a phone number and fans out only to what the caller may view", async () => {
    search.run.mockResolvedValue([
      {
        kind: "MERCHANT",
        id: "2",
        title: "Baraka",
        subtitle: "",
        status: null,
        amount: null,
        currency: null,
        occurredAt: null,
      },
    ]);
    const result = await searchAction("0722 334 455");
    expect(result.data?.detected).toContain("PHONE");
    const [, permissions] = search.run.mock.calls[0];
    expect(permissions).toMatchObject({
      merchant: true,
      collection: true,
      payout: true,
      ledger: true,
    });
  });

  it("links a result to its page only for users who can open it", async () => {
    search.run.mockResolvedValue([
      {
        kind: "MERCHANT",
        id: "2",
        title: "Baraka",
        subtitle: "",
        status: null,
        amount: null,
        currency: null,
        occurredAt: null,
      },
    ]);
    const linked = await searchAction("BARAKA");
    expect(linked.data?.results[0].href).toBe("/onboarding/merchants/2");
    signInAs("john.doe"); // an Admin: no area
    search.run.mockResolvedValue([
      {
        kind: "MERCHANT",
        id: "2",
        title: "Baraka",
        subtitle: "",
        status: null,
        amount: null,
        currency: null,
        occurredAt: null,
      },
    ]);
    const unlinked = await searchAction("BARAKA");
    expect(unlinked.data?.results[0].href).toBeUndefined();
  });

  it("turns a fan-out failure into a service-unavailable message", async () => {
    search.run.mockRejectedValue(new Error("boom"));
    const result = await searchAction("BARAKA");
    expect(result).toMatchObject({ success: false });
  });
});
