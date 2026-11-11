import { describe, expect, it } from "vitest";
import RootLayout, { metadata } from "./layout";

describe("root metadata", () => {
  it("identifies the Onwards PSP back office", () => {
    expect(metadata.title).toBe("Onwards PSP Back Office");
    expect(metadata.description).toContain("collections and payouts");
  });
});

describe("root layout", () => {
  it("keeps the light theme fixed", () => {
    const html = RootLayout({ children: null, params: Promise.resolve({}) });
    const themeProvider = html.props.children.props.children;

    expect(themeProvider.props.defaultTheme).toBe("light");
    expect(themeProvider.props.enableSystem).toBe(false);
    expect(themeProvider.props.forcedTheme).toBe("light");
  });
});
