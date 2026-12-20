import { createApiClient } from "@app/contracts/client";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";

function setup() {
  const { auth, events, rateLimiter, profiles, profileRepository, acceptanceRepository } =
    testIdentidad();
  return createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    auth,
    events,
    rateLimiter,
    profiles,
    profileRepository,
    acceptanceRepository,
  });
}

describe("createApiClient", () => {
  it("calls the real app and returns typed data", async () => {
    const app = setup();
    const client = createApiClient("http://api", { fetch: (req) => app.fetch(req) });
    const { data, error } = await client.GET("/v1/sistema/estado");
    expect(error).toBeUndefined();
    expect(data?.status).toBe("ok");
    expect(data?.minAppVersion).toBe("0.1.0");
  });

  it("gives up on a fetch that never answers after timeoutMs", async () => {
    // Like a real fetch, the fake rejects when its request is aborted. It also keeps the
    // request in flight referenced, as a real fetch does: Node links the request's signal to
    // AbortSignal.any/timeout through weak references, so an unreferenced request can be
    // garbage-collected before the timeout fires and the test hangs.
    const inFlight: Request[] = [];
    const hanging = (req: Request) =>
      new Promise<Response>((_resolve, reject) => {
        inFlight.push(req);
        req.signal.addEventListener("abort", () => {
          reject(new Error("aborted", { cause: req.signal.reason }));
        });
      });
    const client = createApiClient("http://api", { fetch: hanging, timeoutMs: 50 });
    const started = Date.now();
    const outcome = await client.GET("/v1/sistema/estado").then(
      (r) => ({ rejected: false as const, r }),
      (e: unknown) => ({ rejected: true as const, e }),
    );
    expect(Date.now() - started).toBeLessThan(500);
    expect(outcome.rejected || outcome.r.error !== undefined).toBe(true);
    expect(inFlight).toHaveLength(1);
  });
});
