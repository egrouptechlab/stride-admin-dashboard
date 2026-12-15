import { ChevronDown } from "lucide-react";
import type { TestLogins } from "@/lib/auth/identity-test-logins";

/**
 * Development and sandbox only: identity's seeded accounts in a collapsed list under the sign-in
 * form. Choosing one fills the username and the shared password.
 */
export function IdentityTestLogins({
  logins,
  onUse,
}: {
  logins: TestLogins;
  onUse: (username: string, password: string) => void;
}) {
  return (
    <details className="group rounded-xl border border-psp-line bg-psp-canvas">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 text-body font-semibold text-psp-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-login-link [&::-webkit-details-marker]:hidden">
        Test logins
        <ChevronDown
          size={18}
          aria-hidden
          className="shrink-0 text-psp-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="flex flex-col gap-4 border-t border-psp-line px-4 py-3">
        <p className="text-note text-psp-muted">
          Password for every account:{" "}
          <code className="font-mono text-psp-body">{logins.password}</code>
          <br />
          Sign-in code: <code className="font-mono text-psp-body">{logins.code}</code>
        </p>
        {logins.groups.map((group) => (
          <section key={group.title} className="flex flex-col gap-1">
            <h2 className="text-note font-semibold text-psp-ink-soft">{group.title}</h2>
            {group.hint && <p className="text-note text-psp-muted">{group.hint}</p>}
            <ul className="flex flex-col">
              {group.logins.map((login) => (
                <li key={login.username}>
                  <button
                    type="button"
                    onClick={() => onUse(login.username, logins.password)}
                    className="flex min-h-11 w-full flex-col justify-center rounded-lg px-2 py-1 text-left text-note hover:bg-white focus-visible:outline-2 focus-visible:outline-psp-login-link"
                  >
                    <span>
                      <code className="font-mono text-psp-body">{login.username}</code> ·{" "}
                      {login.name}
                    </span>
                    <span className="text-psp-muted">
                      {login.role}
                      {login.note ? ` · ${login.note}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}
