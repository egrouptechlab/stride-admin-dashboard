import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { useColumnChoice } from "./column-choice";
import type { DataColumn } from "./data-table";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

type Row = { id: number };
const columns: DataColumn<Row>[] = [
  { id: "a", header: "A", pinned: true, cell: () => "a" },
  { id: "b", header: "B", cell: () => "b" },
  { id: "c", header: "C", optional: true, cell: () => "c" },
  { id: "d", header: "D", cell: () => "d" },
];

function Probe() {
  const { visible, menu } = useColumnChoice("Probe", columns);
  return (
    <>
      <p data-testid="shown">{visible.map((column) => column.id).join(",")}</p>
      {menu}
    </>
  );
}

describe("column choice", () => {
  it("hides optional columns at first and offers a Columns menu", () => {
    render(<Probe />);
    expect(screen.getByTestId("shown")).toHaveTextContent("a,b,d");
    expect(screen.getByRole("button", { name: /Columns/ })).toHaveTextContent("3/4");
  });

  it("uses the choice saved in this browser, always keeping pinned columns", () => {
    window.localStorage.setItem("psp:columns:Probe", JSON.stringify(["c"]));
    render(<Probe />);
    expect(screen.getByTestId("shown")).toHaveTextContent("a,c");
  });

  it("ignores a broken saved value", () => {
    window.localStorage.setItem("psp:columns:Probe", "{not json");
    render(<Probe />);
    expect(screen.getByTestId("shown")).toHaveTextContent("a,b,d");
  });
});
