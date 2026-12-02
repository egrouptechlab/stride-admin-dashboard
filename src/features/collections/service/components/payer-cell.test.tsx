import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { receiptRowSchema } from "../schemas";
import type { LookupRow } from "../model";
import { columnsFor } from "./parts";

const payerCell = (fields: Record<string, unknown>) => {
  const row = receiptRowSchema.parse({ publicId: "r-1", status: "ALLOCATED", ...fields });
  const item = { source: "receipts", row, raw: row } as LookupRow;
  const column = columnsFor("receipts").find((each) => each.id === "payer")!;
  render(<>{column.cell(item)}</>);
};

afterEach(cleanup);

describe("received payments payer cell", () => {
  it("says the name is still to come when an STK payment has only the number", () => {
    payerCell({ payerMsisdn: "254706006083", allocationMethod: "PAYMENT_REQUEST" });
    expect(screen.getByText("No name yet")).toBeInTheDocument();
    expect(screen.getByText("254706006083")).toBeInTheDocument();
  });

  it("shows the name and that the provider hid the number on a C2B payment", () => {
    payerCell({ payerFirstName: "SAMUEL", allocationMethod: "REFERENCE_CODE" });
    expect(screen.getByText("SAMUEL")).toBeInTheDocument();
    expect(screen.getByText("Number hidden by provider")).toBeInTheDocument();
    expect(screen.queryByText("No name yet")).not.toBeInTheDocument();
  });
});

describe("received payments bill reference", () => {
  it("shows the merchant's bill reference when the service sends one", () => {
    const row = receiptRowSchema.parse({
      publicId: "r-2",
      status: "ALLOCATED",
      merchantBillRef: "INV-2291",
    });
    const column = columnsFor("receipts").find((each) => each.id === "billRef")!;
    render(<>{column.cell({ source: "receipts", row, raw: row } as LookupRow)}</>);
    expect(screen.getByText("INV-2291")).toBeInTheDocument();
  });
});
