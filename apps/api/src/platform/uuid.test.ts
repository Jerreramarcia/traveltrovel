import { describe, expect, it } from "vitest";
import { uuidv7 } from "./uuid.js";

describe("uuidv7", () => {
  it("has version 7 and the RFC variant", () => {
    expect(uuidv7()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("encodes the timestamp in the first 48 bits", () => {
    const id = uuidv7(Date.UTC(2026, 11, 19, 10, 0, 0));
    const ms = parseInt(id.replace(/-/g, "").slice(0, 12), 16);
    expect(ms).toBe(Date.UTC(2026, 11, 19, 10, 0, 0));
  });

  it("sorts by time and does not repeat", () => {
    const a = uuidv7(1_000_000_000_000);
    const b = uuidv7(1_000_000_000_001);
    expect(a < b).toBe(true);
    expect(uuidv7(5)).not.toBe(uuidv7(5));
  });
});
