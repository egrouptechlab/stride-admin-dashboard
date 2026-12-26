import "server-only";
import { createApiClient } from "./client";
import {
  CollectionServiceTransport,
  collectionServiceSettings,
  RoutedTransport,
} from "./collection-service-transport";
import { LiveApiTransport } from "./live-transport";
import { IdentityRoutedTransport, identityTransport } from "./identity-transport";
import { identityMode } from "./identity-routes";
import type { ApiTransport } from "./transport";

/** The BFF's live transport. */
function portalTransport(): ApiTransport {
  const baseUrl = process.env.PORTAL_API_BASE_URL;
  if (!baseUrl || !/^https?:\/\//.test(baseUrl))
    throw new Error("PORTAL_API_BASE_URL must be an HTTP(S) URL");
  const timeout = Number(process.env.PORTAL_API_TIMEOUT_MS ?? 10000);
  if (!Number.isInteger(timeout) || timeout <= 0) throw new Error("Invalid PORTAL_API_TIMEOUT_MS");
  return new LiveApiTransport(baseUrl, timeout);
}

/**
 * The portal's API client. collection-service's lookup routes always go to the service itself,
 * live; everything else goes to the BFF's transport.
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
