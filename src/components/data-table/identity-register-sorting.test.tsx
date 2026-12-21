import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AuditRegister } from "@/features/audit/components/audit-register";
import type { AuditPage } from "@/features/audit/model";
import { MerchantRegister } from "@/features/merchants/components/merchant-register";
import type { MerchantOptions, MerchantPage } from "@/features/merchants/model";
import { StaffRegister } from "@/features/staff/components/staff-register";
import type { StaffPage } from "@/features/staff/model";

// identity's lists take no sort, so these tables sort the rows they already hold.
const load = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/audit/actions", () => ({ loadAuditPageAction: load }));
vi.mock("@/features/audit/export-actions", () => ({ exportAuditAction: vi.fn() }));
vi.mock("@/features/merchants/actions", () => ({ loadMerchantsPageAction: load }));
vi.mock("@/features/merchants/export-actions", () => ({ exportMerchantsAction: vi.fn() }));
vi.mock("@/features/staff/actions", () => ({ loadStaffPageAction: load }));
vi.mock("@/features/staff/export-actions", () => ({ exportStaffAction: vi.fn() }));
vi.mock("@/features/staff/components/staff-drawer", () => ({ StaffDrawer: () => null }));
vi.mock("@/features/staff/components/staff-form-dialog", () => ({ StaffFormDialog: () => null }));
afterEach(() => {
  cleanup();
  load.mockReset();
});

const paging = { page: 1, pageSize: 10, totalItems: 3, totalPages: 1 };

/** Clicks a column header, then returns which of `texts` each body row holds, top to bottom. */
function orderAfterClicking(table: string, header: string, texts: string[]) {
  const view = within(screen.getByRole("table", { name: table }));
  const [headers] = view.getAllByRole("row");
  fireEvent.click(within(headers).getByRole("button", { name: new RegExp(header) }));
  return view
    .getAllByRole("row")
    .map((row) => texts.find((text) => row.textContent?.includes(text)))
    .filter(Boolean);
}

/** A list reload is started by a timer, so give one the chance to run before checking. */
async function expectNoReload() {
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(load).not.toHaveBeenCalled();
}

it("sorts the merchants on screen, stages in pipeline order", async () => {
  const merchant = (id: number, tradingName: string, stage: string) => ({
    id,
    tradingName,
    legalName: "Legal",
    registrationNumber: null,
    countryCode: "KE",
    merchantCode: null,
    status: "ACTIVE",
    kybStatus: "PENDING",
    stage,
    effectiveStatus: "ACTIVE",
    features: [],
    documentCount: 0,
    organisationType: null,
    documentsAwaitingReview: null,
    peopleCount: null,
    userCount: null,
    createdBy: null,
    createdAt: `2026-12-0${id}T08:00:00Z`,
    updatedAt: `2026-12-0${id}T08:00:00Z`,
  });
  const names = ["Baraka", "Acme", "Chui"];
  const initial = {
    ...paging,
    items: [
      merchant(3, "Baraka", "LIVE"),
      merchant(2, "Acme", "KYB_IN_REVIEW"),
      merchant(1, "Chui", "CAPTURED"),
    ],
    totals: {},
  } as MerchantPage;
  const options = { countries: [], organisationTypes: [] } as unknown as MerchantOptions;
  render(
    <MerchantRegister
      initial={initial}
      initialQuery={{ page: 1, pageSize: 10 }}
      options={options}
      canCapture={false}
      canExport={false}
    />
  );
  expect(orderAfterClicking("Merchants", "Merchant", names)).toEqual(["Acme", "Baraka", "Chui"]);
  expect(orderAfterClicking("Merchants", "Merchant", names)).toEqual(["Chui", "Baraka", "Acme"]);
  expect(orderAfterClicking("Merchants", "Stage", names)).toEqual(["Chui", "Acme", "Baraka"]);
  expect(orderAfterClicking("Merchants", "Captured", names)).toEqual(["Chui", "Acme", "Baraka"]);
  await expectNoReload();
});

it("sorts the users on screen", async () => {
  const user = (id: number, name: string, status: string) => ({
    id,
    username: `user${id}`,
    name,
    email: null,
    phoneMasked: null,
    status,
    roles: [],
    backOffice: "ACTIVE",
    locked: false,
    passwordChangeRequired: false,
    createdBy: null,
    createdAt: `2026-12-0${id}T08:00:00Z`,
    updatedAt: `2026-12-0${id}T09:00:00Z`,
  });
  const names = ["Brian", "Achieng", "Cheptoo"];
  const initial = {
    ...paging,
    items: [
      user(3, "Brian", "SUSPENDED"),
      user(2, "Achieng", "ACTIVE"),
      user(1, "Cheptoo", "ACTIVE"),
    ],
    totals: {},
  } as unknown as StaffPage;
  render(
    <StaffRegister
      initial={initial}
      initialQuery={{ page: 1, pageSize: 10 }}
      selfId={9}
      canExport={false}
    />
  );
  expect(orderAfterClicking("Users", "^User", names)).toEqual(["Achieng", "Brian", "Cheptoo"]);
  expect(orderAfterClicking("Users", "Account", names)).toEqual(["Achieng", "Cheptoo", "Brian"]);
  expect(orderAfterClicking("Users", "Last changed", names)).toEqual([
    "Cheptoo",
    "Achieng",
    "Brian",
  ]);
  await expectNoReload();
});

it("sorts the audit entries on screen", async () => {
  const entry = (id: number, organisationName: string, action: string) => ({
    id,
    userId: 1,
    actorType: "USER",
    userName: "Ann",
    apiClientId: null,
    apiClientName: null,
    organisationId: id,
    organisationName,
    channel: null,
    action,
    entityType: null,
    entityId: null,
    oldValues: null,
    newValues: null,
    ipAddress: null,
    createdAt: `2026-12-0${id}T08:00:00Z`,
  });
  const names = ["Org-B", "Org-A"];
  const initial = {
    ...paging,
    items: [entry(2, "Org-B", "MERCHANT_UPDATED"), entry(1, "Org-A", "MERCHANT_CREATED")],
    totals: { all: 2, today: 0, last7Days: 2 },
  } as unknown as AuditPage;
  render(
    <AuditRegister
      initial={initial}
      initialQuery={{ page: 1, pageSize: 10 }}
      actorName={null}
      actions={[]}
      canExport={false}
    />
  );
  expect(orderAfterClicking("Audit log", "When", names)).toEqual(["Org-A", "Org-B"]);
  expect(orderAfterClicking("Audit log", "When", names)).toEqual(["Org-B", "Org-A"]);
  expect(orderAfterClicking("Audit log", "Action", names)).toEqual(["Org-A", "Org-B"]);
  await expectNoReload();
});
