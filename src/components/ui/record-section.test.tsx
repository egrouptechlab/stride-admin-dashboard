import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { RecordSection } from "./record-section";
import { RecordStatusBadge } from "./record-status";

afterEach(cleanup);

describe("record section", () => {
  it("passes already-masked notes through untouched", () => {
    render(
      <RecordSection
        status="ACTIVE"
        notes={[["Outcome notes", <span key="x">•••••••• plan</span>]]}
      />
    );
    expect(screen.getByText("•••••••• plan")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reveal|hide/i })).not.toBeInTheDocument();
  });
});

describe("record status badge", () => {
  it("words the status in plain case", () => {
    render(<RecordStatusBadge status="DISABLED" />);
    expect(screen.getByText("Disabled")).toBeInTheDocument();
  });
});
