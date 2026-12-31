import { ErrorResponseSchema, SystemStatusSchema } from "@app/contracts";
import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";
import type { Config } from "./platform/config.js";
import type { ErrorReporter, Logger } from "./platform/observability.js";

const CONFIG: Config = testConfig();

function identidadDeps() {
  const identidad = testIdentidad();
  return {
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
  };
}

function setup(minAppVersion: string | null = "0.1.0") {
  const captured: unknown[] = [];
  const errorReporter: ErrorReporter = { capture: (e) => void captured.push(e) };
  const logger: Logger = { info() {}, error() {} };
  const settings = new InMemorySettingsRepository(minAppVersion);
  const app = createApp({
    config: CONFIG,
    settings,
    errorReporter,
    logger,
    ...identidadDeps(),
  });
  return { app, settings, captured };
}

describe("GET /v1/sistema/estado", () => {
  it("returns 200 with a valid SystemStatus", async () => {
    const { app } = setup();
    const res = await app.request("/v1/sistema/estado");
    expect(res.status).toBe(200);
    const body = SystemStatusSchema.parse(await res.json());
    expect(body).toEqual({ status: "ok", minAppVersion: "0.1.0", environment: "local" });
  });

  it("returns 503 degraded when the repository is down", async () => {
    const { app, settings } = setup();
    settings.failWith(new Error("db down"));
    const res = await app.request("/v1/sistema/estado");
    expect(res.status).toBe(503);
    expect(SystemStatusSchema.parse(await res.json())).toMatchObject({
      status: "degraded",
      minAppVersion: null,
    });
  });
});

describe("error handling", () => {
  it("returns a JSON 404 for unknown routes", async () => {
    const { app } = setup();
    const res = await app.request("/v1/no-existe");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(ErrorResponseSchema.parse(await res.json()).error.code).toBe("NOT_FOUND");
  });

  it("returns a JSON 500 without leaking details and reports the error", async () => {
    const { app, captured } = setup();
    app.get("/__test/boom", () => {
      throw new Error("boom");
    });
    const res = await app.request("/__test/boom");
    const text = await res.text();
    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(ErrorResponseSchema.parse(JSON.parse(text)).error.code).toBe("INTERNAL_ERROR");
    expect(text).not.toContain("boom");
    expect(text).not.toContain("at ");
    expect(captured).toHaveLength(1);
  });

  it("still returns the JSON 500 when the reporter itself throws", async () => {
    const app = createApp({
      config: CONFIG,
      settings: new InMemorySettingsRepository("0.1.0"),
      errorReporter: {
        capture() {
          throw new Error("reporter down");
        },
      },
      logger: { info() {}, error() {} },
      ...identidadDeps(),
    });
    app.get("/__test/boom", () => {
      throw new Error("boom");
    });
    const res = await app.request("/__test/boom");
    expect(res.status).toBe(500);
    expect(ErrorResponseSchema.parse(await res.json()).error.code).toBe("INTERNAL_ERROR");
  });

  it("sends the details of a DomainError in error.details", async () => {
    const { app } = setup();
    app.get("/__test/details", () => {
      throw new DomainError("X", "m", 409, { days: [4] });
    });
    const res = await app.request("/__test/details");
    expect(res.status).toBe(409);
    expect(ErrorResponseSchema.parse(await res.json()).error.details).toEqual({ days: [4] });
  });

  it("maps a DomainError to 400 with its code and does not report it", async () => {
    const { app, captured } = setup();
    app.get("/__test/domain", () => {
      throw new DomainError("X", "m");
    });
    const res = await app.request("/__test/domain");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: "X", message: "m" } });
    expect(captured).toHaveLength(0);
  });
});

describe("CORS", () => {
  const ORIGIN = "http://localhost:8081";
  function preflight(app: ReturnType<typeof createApp>, origin: string) {
    return app.request("/v1/viajes", {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type,x-refresh-token",
      },
    });
  }
  function appWith(corsOrigins: string[]) {
    return createApp({
      config: testConfig({ corsOrigins }),
      settings: new InMemorySettingsRepository("0.1.0"),
      errorReporter: { capture() {} },
      logger: { info() {}, error() {} },
      ...identidadDeps(),
    });
  }

  it("allows the listed origin and its headers", async () => {
    const res = await preflight(appWith([ORIGIN]), ORIGIN);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    const headers = (res.headers.get("Access-Control-Allow-Headers") ?? "").toLowerCase();
    for (const h of ["authorization", "content-type", "x-refresh-token"]) {
      expect(headers).toContain(h);
    }
  });

  it("does not allow another origin", async () => {
    const res = await preflight(appWith([ORIGIN]), "https://evil.example");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("keeps the CORS header on error responses (4xx and 5xx), so the browser can read them", async () => {
    const app = appWith([ORIGIN]);
    app.get("/__test/boom", () => {
      throw new Error("boom");
    });
    const responses = {
      // Sin sesión: 401 desde el middleware de auth.
      unauthenticated: await app.request("/v1/viajes", { headers: { Origin: ORIGIN } }),
      // Ruta que no existe: `app.notFound`.
      notFound: await app.request("/v1/no-existe", { headers: { Origin: ORIGIN } }),
      // Error no controlado: `app.onError`.
      internal: await app.request("/__test/boom", { headers: { Origin: ORIGIN } }),
    };
    expect(responses.unauthenticated.status).toBe(401);
    expect(responses.notFound.status).toBe(404);
    expect(responses.internal.status).toBe(500);
    for (const res of Object.values(responses)) {
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    }
  });

  it("adds no CORS header to error responses without corsOrigins", async () => {
    const app = appWith([]);
    app.get("/__test/boom", () => {
      throw new Error("boom");
    });
    for (const path of ["/v1/viajes", "/v1/no-existe", "/__test/boom"]) {
      const res = await app.request(path, { headers: { Origin: ORIGIN } });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });

  it("adds no CORS header without corsOrigins", async () => {
    const app = appWith([]);
    const pre = await preflight(app, ORIGIN);
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBeNull();
    const res = await app.request("/v1/sistema/estado", { headers: { Origin: ORIGIN } });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});
