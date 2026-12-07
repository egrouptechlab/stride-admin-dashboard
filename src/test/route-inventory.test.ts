import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getSession = vi.fn();
vi.mock("@/lib/auth/session-server", () => ({ getSession }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

const root = join(process.cwd(), "src");
const app = join(root, "app");

// The authenticated screens: the workspace picker and each team workspace's pages. A feature
// brief adds its pages to its workspace's list here.
const screenRoutes: Record<string, string[]> = {
  picker: ["(portal)/workspaces/page.tsx"],
  onboarding: [
    "(portal)/onboarding/page.tsx",
    "(portal)/onboarding/merchants/new/page.tsx",
    "(portal)/onboarding/merchants/[id]/page.tsx",
  ],
  collections: [
    "(portal)/collections/page.tsx",
    "(portal)/collections/requests/page.tsx",
    "(portal)/collections/requests/[publicId]/page.tsx",
    "(portal)/collections/pushes/page.tsx",
    "(portal)/collections/payments/page.tsx",
    "(portal)/collections/payments/[publicId]/page.tsx",
    "(portal)/collections/references/page.tsx",
    "(portal)/collections/callbacks/page.tsx",
    "(portal)/collections/callbacks/[id]/page.tsx",
    "(portal)/collections/providers/page.tsx",
    "(portal)/collections/configuration/page.tsx",
    "(portal)/collections/charge-types/page.tsx",
    "(portal)/collections/merchants/page.tsx",
    "(portal)/collections/merchants/[id]/page.tsx",
    "(portal)/collections/paybills/page.tsx",
    "(portal)/collections/service-charges/page.tsx",
    "(portal)/collections/fee-bands/page.tsx",
    "(portal)/collections/fee-plans/page.tsx",
    "(portal)/collections/fee-plans/[id]/page.tsx",
    "(portal)/collections/suspense/page.tsx",
    "(portal)/collections/suspense/[id]/page.tsx",
    "(portal)/collections/webhooks/page.tsx",
    "(portal)/collections/webhooks/[id]/page.tsx",
    "(portal)/collections/lookup-reports/page.tsx",
    "(portal)/collections/charges-report/page.tsx",
  ],
  payouts: [
    "(portal)/payouts/page.tsx",
    "(portal)/payouts/list/page.tsx",
    "(portal)/payouts/list/[publicId]/page.tsx",
    "(portal)/payouts/unknown/page.tsx",
    "(portal)/payouts/charges/page.tsx",
    "(portal)/payouts/accounts/page.tsx",
    "(portal)/payouts/merchants/page.tsx",
    "(portal)/payouts/merchants/[id]/page.tsx",
    "(portal)/payouts/fee-bands/page.tsx",
    "(portal)/payouts/service-charges/page.tsx",
    "(portal)/payouts/charge-types/page.tsx",
    "(portal)/payouts/configuration/page.tsx",
    "(portal)/payouts/approvals/page.tsx",
    "(portal)/payouts/attention/page.tsx",
    "(portal)/payouts/screening/page.tsx",
    "(portal)/payouts/batches/page.tsx",
    "(portal)/payouts/batches/[publicId]/page.tsx",
    "(portal)/payouts/beneficiaries/page.tsx",
    "(portal)/payouts/beneficiaries/[publicId]/page.tsx",
    "(portal)/payouts/float/page.tsx",
    "(portal)/payouts/routes/page.tsx",
    "(portal)/payouts/fee-plans/page.tsx",
    "(portal)/payouts/fee-plans/[id]/page.tsx",
    "(portal)/payouts/webhooks/page.tsx",
    "(portal)/payouts/webhooks/[id]/page.tsx",
  ],
  finance: [
    "(portal)/finance/page.tsx",
    "(portal)/finance/accounts/page.tsx",
    "(portal)/finance/adjustments/[id]/page.tsx",
    "(portal)/finance/adjustments/new/page.tsx",
    "(portal)/finance/adjustments/page.tsx",
    "(portal)/finance/accounts/[id]/page.tsx",
    "(portal)/finance/balances/page.tsx",
    "(portal)/finance/controls/page.tsx",
    "(portal)/finance/entries/page.tsx",
    "(portal)/finance/entries/[id]/page.tsx",
    "(portal)/finance/float/page.tsx",
    "(portal)/finance/holds/page.tsx",
    "(portal)/finance/reconciliation/page.tsx",
    "(portal)/finance/revenue/page.tsx",
  ],
  admin: [
    "(portal)/admin/page.tsx",
    "(portal)/admin/staff/page.tsx",
    "(portal)/admin/roles/page.tsx",
    "(portal)/audit/page.tsx",
  ],
};

function pageFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pageFiles(path);
    return /^(page|route)\.tsx?$/.test(name) ? [relative(app, path).split(sep).join("/")] : [];
  });
}

beforeEach(() => {
  getSession.mockReset();
});

describe("route inventory", () => {
  it("implements exactly the picker and the workspaces' pages, plus login and the root redirect", () => {
    const expected = [
      ...Object.values(screenRoutes).flat(),
      "(auth)/login/page.tsx",
      // Redirect: the root to the user's workspace.
      "page.tsx",
    ].sort();
    expect(pageFiles(app).sort()).toEqual(expected);
  });
});

describe("root route", () => {
  it("sends a user with several workspaces into the first of their own", async () => {
    getSession.mockResolvedValue({
      user: { id: 14 },
      // Works in Payouts (upload) and reads Finance: two workspaces of their own.
      grants: [
        { permissionCode: "psp.payout.view" },
        { permissionCode: "psp.payout.upload" },
        { permissionCode: "psp.ledger.view" },
      ],
    });
    const { default: Home } = await import("@/app/page");
    await expect(Home()).rejects.toThrow("REDIRECT:/payouts");
  });

  it("sends a user with a single workspace straight into it", async () => {
    getSession.mockResolvedValue({
      user: { id: 6 },
      grants: [{ permissionCode: "psp.collection.view" }],
    });
    const { default: Home } = await import("@/app/page");
    await expect(Home()).rejects.toThrow("REDIRECT:/collections");
  });

  it("sends a visitor without a valid session to login", async () => {
    getSession.mockResolvedValue(null);
    const { default: Home } = await import("@/app/page");
    await expect(Home()).rejects.toThrow("REDIRECT:/login");
  });
});
