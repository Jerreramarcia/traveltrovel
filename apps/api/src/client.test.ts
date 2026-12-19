import { createApiClient } from "@app/contracts/client";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";

function setup() {
  return createApp({
    config: {
      environment: "local",
      databaseUrl: "postgres://x/y",
      sentryDsn: undefined,
      auth: {
        url: "https://auth.invalid/neondb/auth",
        jwksUrl: "https://auth.invalid/neondb/auth/.well-known/jwks.json",
        origin: "http://localhost",
        adminEmail: "admin@example.test",
        adminPassword: "sin-uso",
      },
    },
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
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
    // Like a real fetch, the fake rejects when its request is aborted.
    const hanging = (req: Request) =>
      new Promise<Response>((_resolve, reject) => {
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
  });
});
