import "server-only";
import { createApiClient } from "./client";
import {
  CollectionServiceTransport,
  collectionServiceSettings,
  RoutedTransport,
} from "./collection-service-transport";
import { HybridApiTransport, parseLiveRoutes } from "./hybrid-transport";
import { LiveApiTransport } from "./live-transport";
import { IdentityRoutedTransport, identityTransport } from "./identity-transport";
import { identityMode } from "./identity-routes";
import { MockApiTransport } from "./mock-transport";
import type { ApiTransport } from "./transport";
import { handleMockRequest } from "../mock-api/handlers";
import { createMockSessionBridge } from "../mock-api/live-session";

/** The BFF's transport for the configured mode: mock, live or hybrid. */
function portalTransport(): ApiTransport {
  const mode = process.env.PORTAL_API_MODE ?? "mock";
  if (mode === "mock") return new MockApiTransport(handleMockRequest);
  if (mode !== "live" && mode !== "hybrid")
    throw new Error("Unknown PORTAL_API_MODE; expected mock, live or hybrid");
  const baseUrl = process.env.PORTAL_API_BASE_URL;
  if (!baseUrl || !/^https?:\/\//.test(baseUrl))
    throw new Error(
      `${mode === "live" ? "Live" : "Hybrid"} API mode requires an HTTP(S) PORTAL_API_BASE_URL`
    );
  const timeout = Number(process.env.PORTAL_API_TIMEOUT_MS ?? 10000);
  if (!Number.isInteger(timeout) || timeout <= 0) throw new Error("Invalid PORTAL_API_TIMEOUT_MS");
  const live = new LiveApiTransport(baseUrl, timeout);
  if (mode === "live") return live;
  const routes = process.env.PORTAL_API_LIVE_ROUTES;
  if (!routes) throw new Error("Hybrid API mode requires PORTAL_API_LIVE_ROUTES");
  return new HybridApiTransport(
    live,
    new MockApiTransport(handleMockRequest),
    parseLiveRoutes(routes),
    createMockSessionBridge(live)
  );
}

/**
 * The portal's API client. collection-service's lookup routes always go to the service itself,
 * live, in every mode; everything else goes to the BFF's transport.
 */
export function createPortalApiClient() {
  return createApiClient(
    new RoutedTransport(
      identityMode()
        ? new IdentityRoutedTransport(identityTransport(), portalTransport())
        : portalTransport(),
      new CollectionServiceTransport(collectionServiceSettings())
    )
  );
}
