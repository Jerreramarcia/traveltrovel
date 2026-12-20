import { describe, expect, it } from "vitest";
import { DomainError } from "./domain-error.js";

describe("DomainError", () => {
  it("has no details by default", () => {
    expect(new DomainError("X", "m").details).toBeUndefined();
  });

  it("carries optional details after the status", () => {
    const error = new DomainError("X", "m", 409, { days: [4] });
    expect(error.status).toBe(409);
    expect(error.details).toEqual({ days: [4] });
  });
});
