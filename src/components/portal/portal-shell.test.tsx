import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
const navigation = vi.hoisted(() => ({ pathname: "/payouts", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/actions", () => ({ logoutAction: vi.fn() }));
vi.mock("@/features/search/actions", () => ({ searchAction: vi.fn() }));
import { PortalShell } from "./portal-shell";
import { PageHeading } from "./page-heading";
afterEach(() => {
  cleanup();
  navigation.pathname = "/payouts";
  navigation.push.mockClear();
});
const session = {
  user: {
    id: 1,
    firstName: "Judy",
    lastName: "Mwangi",
    name: "Judy Mwangi",
    email: "judy@creaw.org",
    initials: "JM",
    roles: ["System Administrator"],
  },
  grants: [{ permissionCode: "psp.payout.view" }],
};
it("shows the signed-in identity and collapses the sidebar", () => {
  render(
    <PortalShell session={session}>
      <p>Content</p>
    </PortalShell>
  );
  expect(screen.getByText("Judy Mwangi")).toBeInTheDocument();
  // The dashboard's period picker sits with its other filters, not in the header.
  expect(screen.queryByRole("button", { name: /Date range/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
  expect(screen.getByText("Overview")).toHaveClass("sr-only");
});
it("toggles the sidebar with Ctrl+B, but not while typing in a field", () => {
  render(
    <PortalShell session={session}>
      <input aria-label="Notes" />
    </PortalShell>
  );
  fireEvent.keyDown(document.body, { key: "b", ctrlKey: true });
  expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
  fireEvent.keyDown(screen.getByLabelText("Notes"), { key: "b", ctrlKey: true });
  expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
  fireEvent.keyDown(document.body, { key: "b", metaKey: true });
  expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
});

it("opens a labelled mobile drawer", async () => {
  render(
    <PortalShell session={session}>
      <p>Content</p>
    </PortalShell>
  );
  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  expect(await screen.findByRole("dialog", { name: "Navigation" })).toBeInTheDocument();
});

it("shows the current page's title in the header, with no search box, and clears it on leaving", () => {
  const { rerender } = render(
    <PortalShell session={session}>
      <PageHeading title="Women's Economic Empowerment" section="Pillars" />
    </PortalShell>
  );
  const header = screen.getByRole("banner");
  expect(header).toHaveTextContent("Women's Economic Empowerment");
  expect(within(header).queryByRole("search")).not.toBeInTheDocument();
  rerender(
    <PortalShell session={session}>
      <PageHeading title="Participants" section="Records" />
    </PortalShell>
  );
  expect(header).toHaveTextContent("Participants");
  expect(header).not.toHaveTextContent("Women's Economic Empowerment");
  rerender(
    <PortalShell session={session}>
      <p>No heading</p>
    </PortalShell>
  );
  expect(header).not.toHaveTextContent("Participants");
});

it("keeps a page's own buttons as a slim row under the breadcrumb, without a big title or description", () => {
  render(
    <PortalShell session={session}>
      <PageHeading
        title="Participants"
        section="Records"
        description="One registry"
        actions={<button type="button">Register participant</button>}
      />
    </PortalShell>
  );
  expect(screen.getByRole("button", { name: "Register participant" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1, name: "Participants" })).toHaveClass("sr-only");
  expect(screen.queryByText("One registry")).not.toBeInTheDocument();
  // The breadcrumb stays on the page: the section, then the page itself, marked as current.
  const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
  expect(crumbs).toHaveTextContent("Records/Participants");
  expect(within(crumbs).getByText("Participants")).toHaveAttribute("aria-current", "page");
  // "Records" isn't a workspace, so nothing links back.
  expect(within(crumbs).queryByRole("link")).toBeNull();
});

it("shows the picker without a sidebar or its toggles", () => {
  navigation.pathname = "/workspaces";
  render(
    <PortalShell session={session}>
      <p>Choose a workspace</p>
    </PortalShell>
  );
  expect(screen.queryByRole("navigation", { name: "Main navigation" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Collapse sidebar" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open navigation" })).not.toBeInTheDocument();
  expect(screen.getByRole("img", { name: /Onwards/ })).toBeInTheDocument();
});
