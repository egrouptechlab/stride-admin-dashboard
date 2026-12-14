import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { identityMode, testLoginsAllowed } from "@/lib/api/identity-routes";
import { IDENTITY_TEST_LOGINS } from "@/lib/auth/identity-test-logins";
import { IdentityLoginForm } from "@/components/features/auth/identity-login-form";
import { LoginForm, type DemoCredentials } from "@/components/features/auth/login-form";
import {
  DEMO_STAFF,
  MOCK_DEMO_USERNAME,
  MOCK_OTP_CODE,
  MOCK_PASSWORD,
  MOCK_TEST_ACCOUNTS,
} from "@/lib/mock-api/seed";

export const metadata: Metadata = {
  title: "Sign in | Stride Pay Back Office",
};

export default async function LoginPage() {
  // Read the API mode per request, so a build made in mock mode never bakes
  // the demo credentials into a live deployment's page.
  await connection();
  if (identityMode())
    return (
      <Suspense fallback={null}>
        <IdentityLoginForm testLogins={testLoginsAllowed() ? IDENTITY_TEST_LOGINS : undefined} />
      </Suspense>
    );
  const demo: DemoCredentials | undefined =
    (process.env.PORTAL_API_MODE ?? "mock") === "mock"
      ? {
          username: MOCK_DEMO_USERNAME,
          password: MOCK_PASSWORD,
          otp: MOCK_OTP_CODE,
          accounts: MOCK_TEST_ACCOUNTS.map(({ username, role }) => {
            const staff = DEMO_STAFF.find((row) => row.username === username);
            return { username, name: `${staff?.first ?? ""} ${staff?.last ?? ""}`.trim(), role };
          }),
        }
      : undefined;
  // LoginForm reads the ?redirect= and ?reset= query params via
  // useSearchParams(), which requires a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <LoginForm demo={demo} />
    </Suspense>
  );
}
