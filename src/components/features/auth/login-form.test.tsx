import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  loginAction: vi.fn(),
  verifyOtpAction: vi.fn(),
  resendOtpAction: vi.fn(),
  requestPasswordResetAction: vi.fn(),
  verifyPasswordResetAction: vi.fn(),
  confirmPasswordResetAction: vi.fn(),
  params: {} as Record<string, string>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useSearchParams: () => ({ get: (key: string) => mocks.params[key] ?? null }),
}));
vi.mock("@/lib/auth/actions", () => ({
  loginAction: mocks.loginAction,
  verifyOtpAction: mocks.verifyOtpAction,
  resendOtpAction: mocks.resendOtpAction,
}));
vi.mock("@/lib/auth/password-actions", () => ({
  requestPasswordResetAction: mocks.requestPasswordResetAction,
  verifyPasswordResetAction: mocks.verifyPasswordResetAction,
  confirmPasswordResetAction: mocks.confirmPasswordResetAction,
}));
import { LoginForm, safeRedirectTarget } from "./login-form";

const CHALLENGE = { maskedPhone: "07•• ••• 344", maskedEmail: "ju•••••@creaw.org" };
const JUDY = { firstName: "Judy", initials: "JM", role: "System Administrator" };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.params = {};
});

function submitCredentials(username = "judy.mwangi", password = "creaw-demo") {
  fireEvent.change(screen.getByLabelText("Email or username"), { target: { value: username } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

async function reachCodeStep() {
  mocks.loginAction.mockResolvedValue({ success: true, challenge: CHALLENGE });
  render(<LoginForm />);
  submitCredentials();
  await screen.findByRole("heading", { name: "Verify it's you" });
}

function enterCode(code: string) {
  fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: code } });
}

describe("sign-in screen", () => {
  it("uses the design's hero copy, areas and footer", () => {
    render(<LoginForm />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Money in. Money out. Books that balance." })
    ).toBeInTheDocument();
    expect(screen.getByText("Your payments in one place")).toBeInTheDocument();
    for (const area of ["Collections", "Payouts", "Balances", "Statements"])
      expect(screen.getByText(area)).toBeInTheDocument();
    expect(
      screen.getByText("Authorised users only. Every action is recorded.")
    ).toBeInTheDocument();
  });

  it("warns when Caps Lock is on while typing the password", () => {
    render(<LoginForm />);
    const password = screen.getByLabelText("Password");
    expect(screen.queryByText("Caps Lock is on")).not.toBeInTheDocument();
    fireEvent.keyUp(password, { key: "A", modifierCapsLock: true });
    expect(screen.getByText("Caps Lock is on")).toBeInTheDocument();
    fireEvent.keyUp(password, { key: "a", modifierCapsLock: false });
    expect(screen.queryByText("Caps Lock is on")).not.toBeInTheDocument();
  });

  it("shows designer labels and reveals the password", () => {
    render(<LoginForm />);
    expect(screen.getByLabelText("Email or username")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
  });

  it("asks for both fields before calling the action", () => {
    render(<LoginForm />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your email or username.");
    expect(mocks.loginAction).not.toHaveBeenCalled();
  });

  it("displays the action error and the lockout warning", async () => {
    mocks.loginAction.mockResolvedValue({ success: false, error: "Incorrect email or password." });
    render(<LoginForm />);
    submitCredentials("judy.mwangi", "wrong");
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password.");
    mocks.loginAction.mockResolvedValue({ success: false, locked: true, error: "Account locked" });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Account locked"));
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("shows the demo credentials only when they are supplied", () => {
    render(<LoginForm />);
    expect(screen.queryByText(/Verification code:/)).not.toBeInTheDocument();
    cleanup();
    render(
      <LoginForm demo={{ username: "judy.mwangi", password: "creaw-demo", code: "123456" }} />
    );
    expect(screen.getByText("123456")).toBeInTheDocument();
    expect(screen.getByText("creaw-demo")).toBeInTheDocument();
  });

  it("prefills the demo username and password only when they are supplied", () => {
    render(<LoginForm />);
    expect(screen.getByLabelText("Email or username")).toHaveValue("");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    cleanup();
    render(
      <LoginForm demo={{ username: "judy.mwangi", password: "creaw-demo", code: "123456" }} />
    );
    expect(screen.getByLabelText("Email or username")).toHaveValue("judy.mwangi");
    expect(screen.getByLabelText("Password")).toHaveValue("creaw-demo");
  });

  it("signs in with the prefilled demo credentials without typing", async () => {
    mocks.loginAction.mockResolvedValue({ success: true, challenge: CHALLENGE });
    render(
      <LoginForm demo={{ username: "judy.mwangi", password: "creaw-demo", code: "123456" }} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("heading", { name: "Verify it's you" });
    expect(mocks.loginAction).toHaveBeenCalledWith("judy.mwangi", "creaw-demo", true);
  });
});

describe("verification step", () => {
  it("follows a correct password with the code step instead of signing in", async () => {
    await reachCodeStep();
    expect(mocks.loginAction).toHaveBeenCalledWith("judy.mwangi", "creaw-demo", true);
    expect(screen.getByText("07•• ••• 344")).toBeInTheDocument();
    expect(screen.getByText("ju•••••@creaw.org")).toBeInTheDocument();
    expect(screen.getByText("Code valid for 10 minutes.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Verify and sign in" })).toBeDisabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("keeps only digits, then welcomes the user and opens a safe same-origin target", async () => {
    mocks.params = { redirect: "//evil.example" };
    mocks.verifyOtpAction.mockResolvedValue({ success: true, user: JUDY });
    await reachCodeStep();
    enterCode("24a68 10");
    expect(screen.getByLabelText("Verification code")).toHaveValue("246810");
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByRole("heading", { name: "Welcome back, Judy" })).toBeInTheDocument();
    expect(screen.getByText(/Signed in as System Administrator/)).toBeInTheDocument();
    expect(mocks.verifyOtpAction).toHaveBeenCalledWith("246810");
    fireEvent.click(screen.getByRole("button", { name: "Continue now" }));
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("opens the requested page once verified", async () => {
    mocks.params = { redirect: "/participants?page=2" };
    mocks.verifyOtpAction.mockResolvedValue({ success: true, user: JUDY });
    await reachCodeStep();
    enterCode("246810");
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue now" }));
    expect(mocks.push).toHaveBeenCalledWith("/participants?page=2");
  });

  it("clears a wrong code and explains", async () => {
    mocks.verifyOtpAction.mockResolvedValue({ success: false, error: "That code isn’t right." });
    await reachCodeStep();
    enterCode("000000");
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That code isn’t right.");
    expect(screen.getByLabelText("Verification code")).toHaveValue("");
  });

  it("returns to the password step when the challenge has expired", async () => {
    mocks.verifyOtpAction.mockResolvedValue({
      success: false,
      expired: true,
      error: "This code has expired. Sign in again to get a new one.",
    });
    await reachCodeStep();
    enterCode("246810");
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("This code has expired.");
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("holds the resend button for 30 seconds and goes back on request", async () => {
    await reachCodeStep();
    const resend = screen.getByRole("button", { name: "Resend in 30s" });
    fireEvent.click(resend);
    expect(mocks.resendOtpAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });
});

describe("password reset", () => {
  async function reachInbox() {
    mocks.requestPasswordResetAction.mockResolvedValue({
      success: true,
      maskedPhone: "•••• ••••",
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    });
    render(<LoginForm />);
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "judy.mwangi@creaw.org" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
    await screen.findByRole("heading", { name: "Check your phone" });
  }

  it("requests a code without exposing a reset link or token", async () => {
    await reachInbox();
    expect(mocks.requestPasswordResetAction).toHaveBeenCalledWith("judy.mwangi@creaw.org");
    expect(screen.getByText(/•••• ••••/)).toBeInTheDocument();
    expect(screen.getByLabelText("Six-digit verification code")).toBeInTheDocument();
  });

  it("verifies the code, updates the password and returns to sign in", async () => {
    mocks.verifyPasswordResetAction.mockResolvedValue({ success: true });
    mocks.confirmPasswordResetAction.mockResolvedValue({ success: true });
    await reachInbox();
    fireEvent.change(screen.getByLabelText("Six-digit verification code"), {
      target: { value: "246810" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await screen.findByRole("heading", { name: "Choose a new password" });
    expect(screen.getByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();
    const update = screen.getByRole("button", { name: "Update password" });
    expect(update).toBeDisabled();
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Str0ng!Passw0rd" },
    });
    expect(screen.getByText("Strong")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "Str0ng!Passw0r" },
    });
    expect(screen.getByText("Passwords don't match yet.")).toBeInTheDocument();
    expect(update).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "Str0ng!Passw0rd" },
    });
    fireEvent.click(update);
    expect(await screen.findByRole("heading", { name: "Password updated" })).toBeInTheDocument();
    expect(mocks.verifyPasswordResetAction).toHaveBeenCalledWith("judy.mwangi@creaw.org", "246810");
    expect(mocks.confirmPasswordResetAction).toHaveBeenCalledWith(
      "judy.mwangi@creaw.org",
      "246810",
      "Str0ng!Passw0rd"
    );
    fireEvent.click(screen.getByRole("button", { name: "Continue to sign in" }));
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("reports a wrong code without proceeding to set a password", async () => {
    mocks.verifyPasswordResetAction.mockResolvedValue({
      success: false,
      error: "The reset code is not valid.",
    });
    await reachInbox();
    fireEvent.change(screen.getByLabelText("Six-digit verification code"), {
      target: { value: "000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    expect(await screen.findByText("The reset code is not valid.")).toBeInTheDocument();
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
  });
});

describe("safeRedirectTarget", () => {
  it.each([
    ["/participants?page=2#top", "/participants?page=2#top"],
    ["/\t/evil.com", "/"],
    ["/\n/evil.com", "/"],
    ["//evil.com", "/"],
    ["/\\evil.com", "/"],
    ["https://evil.com", "/"],
    [null, "/"],
  ])("sends %j to %j", (input, expected) => {
    expect(safeRedirectTarget(input)).toBe(expected);
  });
});
