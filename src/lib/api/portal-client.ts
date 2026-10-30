import "server-only";
import { createApiClient } from "./client";
import { HybridApiTransport, parseLiveRoutes } from "./hybrid-transport";
import { LiveApiTransport } from "./live-transport";
import { MockApiTransport } from "./mock-transport";
import { handleMockRequest } from "../mock-api/handlers";
import { createMockSessionBridge } from "../mock-api/live-session";

export function createPortalApiClient() {
  const mode = process.env.PORTAL_API_MODE ?? "mock";
  if (mode === "mock") return createApiClient(new MockApiTransport(handleMockRequest));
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
  if (mode === "live") return createApiClient(live);
  const routes = process.env.PORTAL_API_LIVE_ROUTES;
  if (!routes) throw new Error("Hybrid API mode requires PORTAL_API_LIVE_ROUTES");
  return createApiClient(
    new HybridApiTransport(
      live,
      new MockApiTransport(handleMockRequest),
      parseLiveRoutes(routes),
      createMockSessionBridge(live)
    )
  );
}
