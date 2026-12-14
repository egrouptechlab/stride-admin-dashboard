import { describe, expect, it } from "vitest";
import { SIDEBAR_SHORTCUT_LABEL, isSidebarShortcut } from "./sidebar-shortcut";

const press = (init: Partial<KeyboardEventInit>, target: HTMLElement = document.body) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, ...init });
  Object.defineProperty(event, "target", { value: target });
  return event;
};

describe("sidebar shortcut", () => {
  it("is Ctrl+B, or ⌘B on a Mac", () => {
    expect(isSidebarShortcut(press({ key: "b", ctrlKey: true }))).toBe(true);
    expect(isSidebarShortcut(press({ key: "B", metaKey: true }))).toBe(true);
    expect(isSidebarShortcut(press({ key: "b" }))).toBe(false);
    expect(isSidebarShortcut(press({ key: "b", ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isSidebarShortcut(press({ key: "b", ctrlKey: true, altKey: true }))).toBe(false);
    expect(isSidebarShortcut(press({ key: "k", ctrlKey: true }))).toBe(false);
  });

  it("ignores key events that carry no key, as browsers send on autofill", () => {
    const autofill = press({ ctrlKey: true });
    Object.defineProperty(autofill, "key", { value: undefined });
    expect(isSidebarShortcut(autofill)).toBe(false);
  });

  it("leaves the keys alone while the user is typing", () => {
    for (const tag of ["input", "textarea", "select"]) {
      const field = document.createElement(tag);
      expect(isSidebarShortcut(press({ key: "b", ctrlKey: true }, field)), tag).toBe(false);
    }
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    expect(isSidebarShortcut(press({ key: "b", ctrlKey: true }, editable))).toBe(false);
  });

  it("names the shortcut for the platform", () => {
    expect(SIDEBAR_SHORTCUT_LABEL("MacIntel")).toBe("⌘B");
    expect(SIDEBAR_SHORTCUT_LABEL("Win32")).toBe("Ctrl+B");
  });
});
