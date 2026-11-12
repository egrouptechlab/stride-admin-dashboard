/**
 * Capture (ONB-03) records who the merchant is; documents (ONB-04) follow on the profile. After
 * capture the profile opens on Documents and checks, saying so, so the next step isn't missed.
 */

/** Where capture sends the user: the new merchant's profile, flagged as just captured. */
export const capturedProfileHref = (id: number) => `/onboarding/merchants/${id}?captured=1`;

/** Tabs a link may open the profile on (e.g. "Documents and checks" from the Merchants list). */
const OPENABLE_TABS = new Set(["documents"]);

/** The profile's opening tab and notice, from its `captured` and `tab` query values. */
export function profileLanding(
  captured: string | string[] | undefined,
  tab?: string | string[] | undefined
) {
  if (captured === "1")
    return { tab: "documents", notice: "Merchant captured. Next, upload their KYB documents." };
  return { tab: typeof tab === "string" && OPENABLE_TABS.has(tab) ? tab : "overview", notice: "" };
}
