import { createApiClient } from "@app/contracts/client";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";

function setup() {
  const identidad = testIdentidad();
  return createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    auth: identidad.auth,
    events: identidad.events,
    rateLimiter: identidad.rateLimiter,
    profiles: identidad.profiles,
    profileRepository: identidad.profileRepository,
    acceptanceRepository: identidad.acceptanceRepository,
    geocoding: identidad.geocoding,
    mapLinks: identidad.mapLinks,
    travelEstimator: identidad.travelEstimator,
    tripRepository: identidad.tripRepository,
    groupRepository: identidad.groupRepository,
    notificationRepository: identidad.notificationRepository,
    expenseRepository: identidad.expenseRepository,
    exchangeRates: identidad.exchangeRates,
    receiptOcr: identidad.receiptOcr,
    timeZones: identidad.timeZones,
    bookingRepository: identidad.bookingRepository,
    photoRepository: identidad.photoRepository,
    videoRepository: identidad.videoRepository,
    memoryRepository: identidad.memoryRepository,
    planMediaRepository: identidad.planMediaRepository,
    planRepository: identidad.planRepository,
    searchIndex: identidad.searchIndex,
    savedRepository: identidad.savedRepository,
    reviewRepository: identidad.reviewRepository,
    reportRepository: identidad.reportRepository,
    fileStorage: identidad.fileStorage,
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

  it("stops when the caller aborts, before timeoutMs", async () => {
    const hanging = (req: Request) =>
      new Promise<Response>((_resolve, reject) => {
        req.signal.addEventListener("abort", () => {
          reject(new Error("aborted", { cause: req.signal.reason }));
        });
      });
    const client = createApiClient("http://api", { fetch: hanging, timeoutMs: 60_000 });
    const caller = new AbortController();
    const pending = client.GET("/v1/sistema/estado", { signal: caller.signal });
    caller.abort(new Error("cancelado por el llamante"));
    await expect(pending).rejects.toThrow("cancelado por el llamante");
  });
});
