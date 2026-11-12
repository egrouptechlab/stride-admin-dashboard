/**
 * Capture (ONB-03) records who the merchant is; documents (ONB-04) follow on the profile. After
 * capture the profile opens on Documents and checks, saying so, so the next step isn't missed.
 */

/** Where capture sends the user: the new merchant's profile, flagged as just captured. */
export const capturedProfileHref = (id: number) => `/onboarding/merchants/${id}?captured=1`;

/** The profile's opening tab and notice, from its `captured` query value. */
export function profileLanding(captured: string | string[] | undefined) {
  return captured === "1"
    ? { tab: "documents", notice: "Merchant captured. Next, upload their KYB documents." }
    : { tab: "overview", notice: "" };
}
