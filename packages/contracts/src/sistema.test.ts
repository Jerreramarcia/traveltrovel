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
  it("rejects an empty code", () => {
    expect(ErrorResponseSchema.safeParse({ error: { code: "", message: "x" } }).success).toBe(
      false,
    );
  });

  it("rejects a body with no code", () => {
    expect(ErrorResponseSchema.safeParse({ error: { message: "x" } }).success).toBe(false);
  });

  it("accepts an open domain code", () => {
    const value = { error: { code: "X", message: "m" } };
    expect(ErrorResponseSchema.parse(value)).toEqual(value);
  });
});
