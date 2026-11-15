import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ExportButton } from "./export-button";
import { ModalForm } from "./modal-form";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("awaits the audited filtered export before starting a download", async () => {
  const events: string[] = [];
  const exportAction = vi.fn(async () => {
    events.push("audit");
    return { success: true as const, filename: "participants.csv", content: "id\n12" };
  });
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => {
      events.push("download");
      return "blob:export";
    }),
  });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(<ExportButton exportAction={exportAction} />);
  fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
  // The design confirms an export before anything is generated.
  expect(exportAction).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
  await waitFor(() => expect(events).toEqual(["audit", "download"]));
  expect(exportAction).toHaveBeenCalledOnce();
});
it("does not download when the audited export fails", async () => {
  const create = vi.spyOn(URL, "createObjectURL");
  render(<ExportButton exportAction={async () => ({ success: false, error: "Export denied" })} />);
  fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
  fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Export denied");
  expect(create).not.toHaveBeenCalled();
});
it("keeps failed modal forms open and displays the server error", async () => {
  const onOpenChange = vi.fn();
  render(
    <ModalForm
      open
      title="Add record"
      description="Enter the record details."
      onOpenChange={onOpenChange}
      action={async () => ({ success: false, error: "A record already exists" })}
    >
      <label>
        Name
        <input name="name" defaultValue="Sample" />
      </label>
    </ModalForm>
  );
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("A record already exists");
  expect(onOpenChange).not.toHaveBeenCalled();
});
