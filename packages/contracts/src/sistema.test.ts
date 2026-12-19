import { describe, expect, it } from "vitest";
import { ErrorResponseSchema } from "./errors.js";
import { SystemStatusSchema } from "./sistema.js";

describe("SystemStatusSchema", () => {
  it("accepts a degraded status without min version", () => {
    const value = { status: "degraded", minAppVersion: null, environment: "staging" };
    expect(SystemStatusSchema.parse(value)).toEqual(value);
  });

  it("rejects an unknown status", () => {
    const result = SystemStatusSchema.safeParse({
      status: "down",
      minAppVersion: null,
      environment: "staging",
    });
    expect(result.success).toBe(false);
  });
});

describe("ErrorResponseSchema", () => {
  it("rejects a code outside the list", () => {
    const result = ErrorResponseSchema.safeParse({ error: { code: "TEAPOT", message: "x" } });
    expect(result.success).toBe(false);
  });
});
