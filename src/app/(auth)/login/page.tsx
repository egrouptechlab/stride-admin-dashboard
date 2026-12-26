import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { identityMode, testLoginsAllowed } from "@/lib/api/identity-routes";
import { IDENTITY_TEST_LOGINS } from "@/lib/auth/identity-test-logins";
import { IdentityLoginForm } from "@/components/features/auth/identity-login-form";
import { LoginForm } from "@/components/features/auth/login-form";

export const metadata: Metadata = {
  title: "Sign in | Stride Pay Back Office",
};

export default async function LoginPage() {
  // Read the API mode per request, so this page's branch is never baked in at build time.
  await connection();
  if (identityMode())
    return (
      <Suspense fallback={null}>
        <IdentityLoginForm testLogins={testLoginsAllowed() ? IDENTITY_TEST_LOGINS : undefined} />
      </Suspense>
    );
  // LoginForm reads the ?redirect= and ?reset= query params via
  // useSearchParams(), which requires a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
