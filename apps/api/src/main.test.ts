import { describe, expect, it } from "vitest";
import { createHandler } from "./main.js";
import type { Logger } from "./platform/observability.js";

describe("Workers entry point", () => {
  it("returns a JSON 500 and logs the bad config when DATABASE_URL is missing", async () => {
    const logged: string[] = [];
    const logger: Logger = {
      info() {},
      error: (msg, fields) => void logged.push(`${msg} ${JSON.stringify(fields)}`),
    };
    const main = createHandler({ logger });
    const waitUntil: unknown[] = [];
    const ctx = {
      waitUntil: (p: unknown) => void waitUntil.push(p),
    } as unknown as ExecutionContext;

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
});
