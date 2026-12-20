import { describe, expect, it } from "vitest";
import { redact } from "./redact.js";

describe("redact", () => {
  it("replaces emails and sensitive keys in a deep copy", () => {
    const input = { email: "a@b.co", nested: { refreshToken: "x" }, list: ["u@v.es", 1] };
    expect(redact(input)).toEqual({
      email: "«email»",
      nested: { refreshToken: "«redacted»" },
      list: ["«email»", 1],
    });
    expect(input.email).toBe("a@b.co");
  });

  it("redacts every sensitive key", () => {
    const keys = [
      "token",
      "accessToken",
      "refreshToken",
      "password",
      "authorization",
      "cookie",
      "verifier",
      "x-refresh-token",
      "X-Refresh-Token",
    ];
    const out = redact(Object.fromEntries(keys.map((k) => [k, "secret"]))) as Record<
      string,
      unknown
    >;
    for (const k of keys) expect(out[k]).toBe("«redacted»");
  });

  it("strips params and emails from a DrizzleQueryError message", () => {
    const err = new Error("Failed query: select 1\nparams: a@b.co,1");
    err.name = "DrizzleQueryError";
    const out = redact(err) as { name: string; message: string };
    expect(out.message).not.toContain("params:");
    expect(out.message).not.toContain("a@b.co");
    expect(out.message).toContain("Failed query: select 1");
  });

  it("removes params and email from any Error message", () => {
    const out = redact(new Error("Failed query: select 1\nparams: a@b.co,1")) as {
      message: string;
    };
    expect(out.message).not.toContain("params:");
    expect(out.message).not.toContain("a@b.co");
  });

  it("handles cycles and primitives", () => {
    const a: Record<string, unknown> = {};
    a.self = a;
    expect(() => redact(a)).not.toThrow();
    expect(redact(3)).toBe(3);
    expect(redact(null)).toBeNull();
  });
});
