import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PageSkeleton, RecordSkeleton, TableSkeleton } from "./skeleton";

afterEach(cleanup);

describe("loading placeholders", () => {
  it.each([
    ["page", <PageSkeleton key="page" />, "Loading the page"],
    ["record", <RecordSkeleton key="record" />, "Loading the record"],
    ["table", <TableSkeleton key="table" />, "Loading records"],
  ])("announces the %s once and hides every block", (_, element, label) => {
    const { container } = render(element);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(label);
    const blocks = container.querySelectorAll(".skeleton-bone");
    expect(blocks.length).toBeGreaterThan(10);
    blocks.forEach((block) => expect(block.closest("[aria-hidden='true']")).not.toBeNull());
  });

  it("draws table rows as cells, not full-width stripes", () => {
    const { container } = render(<TableSkeleton rows={3} />);
    const rows = container.querySelectorAll(".border-b");
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows[1].querySelectorAll(".skeleton-bone").length).toBe(6);
  });
});
