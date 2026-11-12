import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { issueMockToken, resetMockStore } from "./store";

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);

type Result = { kind: string; id: string; title: string; subtitle: string };
async function search(username: string, query: unknown) {
  const reply = await handleMockRequest({
    method: "POST",
    path: "/search",
    routeTemplate: "/search",
    correlationId: "search-test",
    token: tokenFor(username),
    body: { query },
  });
  return reply as typeof reply & { data: { detected: string[]; results: Result[] } | null };
}
const kindsOf = (results: Result[]) => [...new Set(results.map((result) => result.kind))].sort();

beforeEach(() => resetMockStore());

describe("POST /search (spec X-03)", () => {
  it("finds a reference by code on every paybill", async () => {
    const reply = await search("faith.njeri", "482 913 859");
    expect(reply.data).toMatchObject({
      detected: ["REFERENCE"],
      results: [{ kind: "REFERENCE", title: "482 913 859" }],
    });
  });

  it("finds a receipt across collections and payouts, limited to what the caller may view", async () => {
    expect(kindsOf((await search("samuel.kariuki", "SJK3L9XQ2P")).data!.results)).toEqual([
      "RECEIVED_PAYMENT",
    ]);
    expect(kindsOf((await search("samuel.kariuki", "SJL8P3ZK1D")).data!.results)).toEqual([
      "PAYOUT",
    ]);
    // A payout operator can't see collections; an onboarding officer can't see payouts.
    expect((await search("mercy.wambui", "SJK3L9XQ2P")).data!.results).toEqual([]);
    expect((await search("brian.otieno", "SJL8P3ZK1D")).data!.results).toEqual([]);
  });

  it("matches a phone however it was typed, and returns only masked numbers", async () => {
    const reply = await search("samuel.kariuki", "0722 334 455");
    expect(kindsOf(reply.data!.results)).toEqual(["PAYMENT_REQUEST", "PAYOUT", "RECEIVED_PAYMENT"]);
    expect(JSON.stringify(reply)).not.toMatch(/254722334455|0722334455|722334455/);
    expect(JSON.stringify(reply)).toContain("••••••4455");
  });

  it("refuses an invalid reference without searching", async () => {
    expect((await search("faith.njeri", "482913858")).data).toEqual({
      detected: ["INVALID_REFERENCE"],
      results: [],
    });
  });

  it("finds merchants by name, code or registration number for any team", async () => {
    for (const query of ["acme", "BARAKA", "PVT-2021-008802"]) {
      const results = (await search("mercy.wambui", query)).data!.results;
      expect(results.filter((result) => result.kind === "MERCHANT")).toHaveLength(1);
    }
  });

  it("finds ledger entries only for finance and auditors", async () => {
    expect((await search("peter.omondi", "LE-70412")).data!.results).toHaveLength(1);
    expect((await search("faith.njeri", "LE-70412")).data!.results).toEqual([]);
  });

  it("gives an administrator without team views no money results", async () => {
    expect((await search("ian.mugo", "SJK3L9XQ2P")).data!.results).toEqual([]);
  });

  it("refuses a missing or oversized query", async () => {
    expect((await search("faith.njeri", 42)).resultCode).toBe(422);
    expect((await search("faith.njeri", "x".repeat(101))).resultCode).toBe(422);
  });
});
