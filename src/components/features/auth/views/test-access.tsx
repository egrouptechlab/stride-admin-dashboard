import type { DemoCredentials } from "../login-form";

/** Mock mode only: the test accounts, their shared password and the one-time code. */
export function TestAccess({ demo }: { demo: DemoCredentials }) {
  return (
    <section
      aria-labelledby="test-access-heading"
      className="flex flex-col gap-3 rounded-xl border border-psp-line bg-psp-canvas p-4"
    >
      <h2 id="test-access-heading" className="text-body font-semibold">
        Test access (mock mode)
      </h2>
      <p className="text-note leading-normal text-psp-muted">
        Password for every account: <code className="font-mono text-psp-body">{demo.password}</code>
        . One-time code: <code className="font-mono text-psp-body">{demo.otp}</code>.
      </p>
      <ul className="flex flex-col gap-2 text-note">
        {demo.accounts.map((account) => (
          <li key={account.username} className="flex flex-col">
            <span>
              <code className="font-mono text-psp-body">{account.username}</code> · {account.name}
            </span>
            <span className="text-psp-muted">{account.role}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
