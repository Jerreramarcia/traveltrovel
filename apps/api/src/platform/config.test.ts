import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

describe("loadConfig", () => {
  it("names every missing variable", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL.*ENVIRONMENT|ENVIRONMENT.*DATABASE_URL/);
  });

  it("rejects a non-postgres URL", () => {
    expect(() => loadConfig({ DATABASE_URL: "mysql://x", ENVIRONMENT: "local" })).toThrow(
      /DATABASE_URL/,
    );
  });

  it("returns the config for valid values", () => {
    expect(loadConfig({ DATABASE_URL: "postgresql://u:p@h/db", ENVIRONMENT: "staging" })).toEqual({
      environment: "staging",
      databaseUrl: "postgresql://u:p@h/db",
      sentryDsn: undefined,
    });
  });
});
