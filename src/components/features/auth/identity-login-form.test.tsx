import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  loginAction: vi.fn(),
  verifyOtpAction: vi.fn(),
  resendOtpAction: vi.fn(),
  logoutAction: vi.fn(),
  changeInitialPasswordAction: vi.fn(),
  params: {} as Record<string, string>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  useSearchParams: () => ({ get: (key: string) => mocks.params[key] ?? null }),
}));
vi.mock("@/lib/auth/actions", () => ({
  loginAction: mocks.loginAction,
  verifyOtpAction: mocks.verifyOtpAction,
  resendOtpAction: mocks.resendOtpAction,
  logoutAction: mocks.logoutAction,
  changeInitialPasswordAction: mocks.changeInitialPasswordAction,
}));
vi.mock("@/lib/auth/password-actions", () => ({ confirmPasswordResetAction: vi.fn() }));
import { IDENTITY_TEST_LOGINS } from "@/lib/auth/identity-test-logins";
import { IdentityLoginForm } from "./identity-login-form";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.params = {};
});

function signIn(password = "Initial-Pass-1") {
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "amina.njeri" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

const CHALLENGE = { maskedPhone: "254712***678", maskedEmail: "am*****@stride.example" };

async function enterCode(code = "123456") {
  await screen.findByRole("heading", { name: "Verify it's you" });
  fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
}

describe("identity sign-in", () => {
  it("opens the portal when no password change is due", async () => {
    mocks.loginAction.mockResolvedValue({ success: true, challenge: CHALLENGE });
    mocks.verifyOtpAction.mockResolvedValue({ success: true, passwordChangeRequired: false });
    render(<IdentityLoginForm />);
    signIn();
    await enterCode();
    expect(mocks.verifyOtpAction).toHaveBeenCalledWith("123456");
    await vi.waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/"));
  });

  it("shows a lockout as a warning", async () => {
    mocks.loginAction.mockResolvedValue({ success: false, error: "Account locked.", locked: true });
    render(<IdentityLoginForm />);
    signIn();
    expect(await screen.findByText("Account locked.")).toBeTruthy();
  });

  it("goes on to replace an initial password without asking for it again", async () => {
    mocks.loginAction.mockResolvedValue({ success: true, challenge: CHALLENGE });
    mocks.verifyOtpAction.mockResolvedValue({ success: true, passwordChangeRequired: true });
    mocks.changeInitialPasswordAction.mockResolvedValue({ success: true });
    render(<IdentityLoginForm />);
    signIn("Initial-Pass-1");
    await enterCode();
    await screen.findByRole("heading", { name: "Choose your own password" });
    expect(screen.queryByLabelText("Initial password")).toBeNull();
    const submit = screen.getByRole("button", { name: "Change password" });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "short" } });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "a-much-longer-password" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "a-much-longer-password" },
    });
    expect((submit as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(submit);
    await screen.findByRole("heading", { name: "Password updated" });
    expect(mocks.changeInitialPasswordAction).toHaveBeenCalledWith(
      "Initial-Pass-1",
      "a-much-longer-password"
    );
  });

  it("keeps the user on the code step after a wrong code", async () => {
    mocks.loginAction.mockResolvedValue({ success: true, challenge: CHALLENGE });
    mocks.verifyOtpAction.mockResolvedValue({ success: false, error: "That code isn't right." });
    render(<IdentityLoginForm />);
    signIn();
    await enterCode("000000");
    expect(await screen.findByText("That code isn't right.")).toBeTruthy();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("asks for the initial password after a page sent the user back", async () => {
    mocks.params = { change: "required" };
    render(<IdentityLoginForm />);
    expect(screen.getByLabelText("Initial password")).toBeTruthy();
  });

  it("signs out when the user postpones the change", async () => {
    mocks.params = { change: "required" };
    mocks.logoutAction.mockResolvedValue(undefined);
    render(<IdentityLoginForm />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out and do this later" }));
    await screen.findByRole("heading", { name: "Sign in" });
    expect(mocks.logoutAction).toHaveBeenCalled();
  });

  it("fills the form from a test login, and lists none unless asked", () => {
    const { unmount } = render(<IdentityLoginForm />);
    expect(screen.queryByText("Test logins")).toBeNull();
    unmount();
    render(<IdentityLoginForm testLogins={IDENTITY_TEST_LOGINS} />);
    fireEvent.click(screen.getByText("finance"));
    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe("finance");
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe(
      IDENTITY_TEST_LOGINS.password
    );
  });
});
