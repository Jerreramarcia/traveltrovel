import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { createHandler } from "./main.js";
import type { Logger } from "./platform/observability.js";

function setup() {
  const logged: string[] = [];
  const logger: Logger = {
    info() {},
    error: (msg, fields) => void logged.push(`${msg} ${JSON.stringify(fields)}`),
  };
  const waitUntil: unknown[] = [];
  const ctx = { waitUntil: (p: unknown) => void waitUntil.push(p) } as unknown as ExecutionContext;
  return { logged, logger, waitUntil, ctx };
}

const env = {
  ENVIRONMENT: "staging",
  DATABASE_URL: "postgres://u:p@h/db",
  NEON_AUTH_URL: "https://ep-x.neonauth.test/neondb/auth",
  NEON_AUTH_JWKS_URL: "https://ep-x.neonauth.test/neondb/auth/.well-known/jwks.json",
  AUTH_ORIGIN: "https://api.test",
  GEOCODER_URL: "https://nominatim.test",
  INVITE_BASE_URL: "https://web.test",
  AUTH_ADMIN_EMAIL: "admin@example.test",
  AUTH_ADMIN_PASSWORD: "clave-admin-1",
  AUTH_STATE_SECRET: "0123456789abcdef0123456789abcdef",
  // Bindings de Rate Limiting de Workers simulados.
  RATE_LIMIT_1: { limit: () => Promise.resolve({ success: true }) },
  RATE_LIMIT_5: { limit: () => Promise.resolve({ success: true }) },
  RATE_LIMIT_30: { limit: () => Promise.resolve({ success: true }) },
  RATE_LIMIT_GEOCODER: { limit: () => Promise.resolve({ success: true }) },
  FILES: {},
};

describe("Workers entry point", () => {
  it("returns a JSON 500 and logs the bad config when DATABASE_URL is missing", async () => {
    const { logged, logger, ctx } = setup();
    const main = createHandler({ logger });

    const res = await main.fetch(
      new Request("http://x/v1/sistema/estado"),
      { ENVIRONMENT: "staging" },
      ctx,
    );
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(JSON.parse(text)).toMatchObject({ error: { code: "INTERNAL_ERROR" } });
    expect(text).not.toContain("DATABASE_URL");
    expect(logged.join("\n")).toContain("DATABASE_URL");
  });

  it("closes the database on the normal path", async () => {
    const { logger, ctx, waitUntil } = setup();
    const closing = Promise.resolve();
    const main = createHandler({
      logger,
      createDb: () => ({ db: {} as never, close: () => closing }),
      createApp: () => ({ fetch: () => new Response("ok") }) as never,
    });

    const res = await main.fetch(new Request("http://x/"), env, ctx);

    expect(res.status).toBe(200);
    expect(waitUntil).toHaveLength(1);
    expect(waitUntil[0]).toBe(closing);
  });

  it("returns a JSON 500 and still closes the database when the setup throws", async () => {
    const { logger, ctx, waitUntil } = setup();
    const closing = Promise.resolve();
    const main = createHandler({
      logger,
      createDb: () => ({ db: {} as never, close: () => closing }),
      createApp: () => {
        throw new Error("wiring broke");
      },
    });

    const res = await main.fetch(new Request("http://x/"), env, ctx);
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(JSON.parse(text)).toMatchObject({ error: { code: "INTERNAL_ERROR" } });
    expect(text).not.toContain("wiring");
    expect(waitUntil).toHaveLength(1);
    expect(waitUntil[0]).toBe(closing);
  });

  it("returns a JSON 500 and does not close anything when opening the database throws", async () => {
    const { logged, logger, ctx, waitUntil } = setup();
    const main = createHandler({
      logger,
      createDb: () => {
        throw new Error("bad url");
      },
    });

    const res = await main.fetch(new Request("http://x/"), env, ctx);
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(JSON.parse(text)).toMatchObject({ error: { code: "INTERNAL_ERROR" } });
    expect(text).not.toContain("bad url");
    expect(logged.join("\n")).toContain("bad url");
    expect(waitUntil).toHaveLength(0);
  });

  it("records a repository failure in the logs when there is no SENTRY_DSN", async () => {
    const { logged, logger, ctx } = setup();
    const main = createHandler({
      logger,
      // `db` vacío: la consulta del repositorio falla y la ruta responde 503 degradado.
      createDb: () => ({ db: {} as never, close: () => Promise.resolve() }),
    });

    const res = await main.fetch(new Request("http://x/v1/sistema/estado"), env, ctx);
    const text = await res.text();

    expect(res.status).toBe(503);
    expect(JSON.parse(text)).toMatchObject({ status: "degraded" });
    const line = logged.find((l) => l.startsWith("captured error"));
    expect(line).toBeDefined();
    expect(line).toContain('"name":"TypeError"');
    expect(line).toContain('"message"');
  });

  it("scheduled sends the review prompts at the trigger's time and closes the database", async () => {
    const { logger, ctx, waitUntil } = setup();
    const closing = Promise.resolve();
    const calls: Date[] = [];
    const main = createHandler({
      logger,
      createDb: () => ({ db: {} as never, close: () => closing }),
      createJobs: () => ({
        sendReviewPrompts: (now) => {
          calls.push(now);
          return Promise.resolve(2);
        },
      }),
    });
    const scheduledTime = Date.parse("2026-12-23T15:00:00Z");

    await main.scheduled({ scheduledTime, cron: "0 * * * *" } as ScheduledController, env, ctx);

    expect(calls).toEqual([new Date(scheduledTime)]);
    expect(waitUntil).toEqual([closing]);
  });

  it("scheduled does not throw when the prompts fail: the error goes to the reporter", async () => {
    const { logged, logger, ctx, waitUntil } = setup();
    const main = createHandler({
      logger,
      createDb: () => ({ db: {} as never, close: () => Promise.resolve() }),
      createJobs: () => ({ sendReviewPrompts: () => Promise.reject(new Error("neon caído")) }),
    });
    const controller = { scheduledTime: Date.now(), cron: "0 * * * *" } as ScheduledController;

    await expect(main.scheduled(controller, env, ctx)).resolves.toBeUndefined();

    const line = logged.find((l) => l.startsWith("captured error"));
    expect(line).toContain("neon caído");
    expect(waitUntil).toHaveLength(1);
  });

  it("scheduled with a bad config logs it and does not throw", async () => {
    const { logged, logger, ctx } = setup();
    const main = createHandler({ logger });
    const controller = { scheduledTime: Date.now(), cron: "0 * * * *" } as ScheduledController;

    await expect(
      main.scheduled(controller, { ENVIRONMENT: "staging" }, ctx),
    ).resolves.toBeUndefined();

    expect(logged.join("\n")).toContain("DATABASE_URL");
  });

  it("logs the message of an unhandled error but never returns it", async () => {
    const { logged, logger, ctx } = setup();
    const main = createHandler({
      logger,
      createDb: () => ({ db: {} as never, close: () => Promise.resolve() }),
      createApp: (deps) => {
        const app = createApp(deps);
        app.get("/boom", () => {
          throw new Error("secret detail");
        });
        return app;
      },
    });

    const res = await main.fetch(new Request("http://x/boom"), env, ctx);
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(text).not.toContain("secret detail");
    expect(logged.join("\n")).toContain("secret detail");
  });
});
