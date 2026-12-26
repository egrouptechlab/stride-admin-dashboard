import "@testing-library/jest-dom/vitest";
import { AsyncLocalStorage } from "node:async_hooks";
import { vi } from "vitest";

// Next.js's server modules look for AsyncLocalStorage once, when they load (its server runtime
// provides it; jsdom does not), and fall back to a stand-in that throws on use. Providing it
// here, before any test file imports Next.js, keeps that from depending on load order.
Object.assign(globalThis, { AsyncLocalStorage });

// withSessionApi() builds a real ApiClient before most tests' mocked feature-api factory
// discards it; give createPortalApiClient() a base URL so that construction doesn't throw.
// Tests exercising the wire itself stub PORTAL_API_BASE_URL (and fetch) themselves.
process.env.PORTAL_API_BASE_URL ??= "https://portal-client.test";

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "mock-inter" }),
  IBM_Plex_Sans: () => ({ variable: "mock-plex" }),
}));
