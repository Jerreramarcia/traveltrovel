import { describe, expect, it } from "vitest";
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

const env = { ENVIRONMENT: "staging", DATABASE_URL: "postgres://u:p@h/db" };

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
    expect(waitUntil).toEqual([closing]);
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
    expect(waitUntil).toEqual([closing]);
  });
});
