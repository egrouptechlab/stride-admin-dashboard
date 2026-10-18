import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { pillarWorkspaces } from "@/components/portal/workspaces";
import { WorkspacePicker } from "./components";

afterEach(cleanup);

describe("workspace picker", () => {
  const pillars = pillarWorkspaces([
    { permissionCode: "DASHBOARD_VIEW", pillarId: 1 },
    { permissionCode: "DASHBOARD_VIEW", pillarId: 2 },
  ]);

  it("links the pillars the user can open and locks the rest", () => {
    render(
      <WorkspacePicker
        firstName="Lilian"
        pillars={pillars}
        canOpenOverview
        canOpenAdministration={false}
      />
    );
    expect(screen.getByText("Welcome back, Lilian")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open VAWG/ })).toHaveAttribute(
      "href",
      "/pillars/vawg"
    );
    expect(screen.getByRole("link", { name: /Open WEE/ })).toHaveAttribute("href", "/pillars/wee");
    const srhr = screen.getByRole("group", { name: "SRHR, no access" });
    expect(srhr).toHaveAttribute("aria-disabled", "true");
    expect(srhr).toHaveTextContent("Ask a system administrator");
    expect(screen.queryByRole("link", { name: /Open SRHR/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /All-pillar overview/ })).toHaveAttribute(
      "href",
      "/dashboard"
    );
    expect(screen.queryByRole("link", { name: /Administration/ })).not.toBeInTheDocument();
  });

  it("explains an account with nothing to open", () => {
    render(
      <WorkspacePicker
        firstName=""
        pillars={pillarWorkspaces([])}
        canOpenOverview={false}
        canOpenAdministration={false}
      />
    );
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByText(/no pillar access yet/)).toBeInTheDocument();
  });

  it("offers Administration to administrators", () => {
    render(
      <WorkspacePicker
        firstName="Judy"
        pillars={pillars}
        canOpenOverview={false}
        canOpenAdministration
      />
    );
    expect(screen.getByRole("link", { name: /Administration/ })).toHaveAttribute("href", "/admin");
  });
});
