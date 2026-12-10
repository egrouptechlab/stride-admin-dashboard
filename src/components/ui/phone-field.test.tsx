import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { chooseOption } from "@/test/searchable-select";
import { PhoneField } from "./phone-field";

afterEach(cleanup);

describe("phone field", () => {
  it("formats a Kenyan number as it's typed and submits it in stored form", () => {
    const { container } = render(<PhoneField name="phoneNumber" errors={{}} />);
    const input = container.querySelector<HTMLInputElement>("#field-phoneNumber")!;
    fireEvent.change(input, { target: { value: "+254717176167" } });
    expect(input.value).toBe("0717 176 167");
    const hidden = container.querySelector<HTMLInputElement>('input[type="hidden"]')!;
    expect(hidden.name).toBe("phoneNumber");
    expect(hidden.value).toBe("0717176167");
    expect(screen.getByRole("combobox", { name: "Phone number country" })).toHaveValue(
      "Kenya (+254)"
    );
  });

  it("switches country and keeps the number's digits", async () => {
    const { container } = render(<PhoneField name="phoneNumber" errors={{}} />);
    const input = container.querySelector<HTMLInputElement>("#field-phoneNumber")!;
    fireEvent.change(input, { target: { value: "0712345678" } });
    await chooseOption("Phone number country", "Uganda", "Uganda (+256)");
    expect(container.querySelector<HTMLInputElement>('input[type="hidden"]')!.value).toBe(
      "256712345678"
    );
  });
});
