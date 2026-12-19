import { afterEach, describe, expect, it, vi } from "vitest";
import {
  composeErrorReporters,
  createConsoleLogger,
  createLoggingErrorReporter,
  type ErrorReporter,
  type Logger,
} from "./observability.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createConsoleLogger", () => {
  it("writes info as a JSON line with level, msg and fields", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    createConsoleLogger().info("hello", { a: 1 });
    const line = JSON.parse(String(log.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(line).toMatchObject({ level: "info", msg: "hello", a: 1 });
    expect(typeof line.time).toBe("string");
  });

  it("writes error to console.error as a JSON line", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    createConsoleLogger().error("bad", { name: "X" });
    expect(JSON.parse(String(err.mock.calls[0]?.[0]))).toMatchObject({
      level: "error",
      msg: "bad",
      name: "X",
    });
  });
});

describe("createLoggingErrorReporter", () => {
  it("logs name, message and context at error level", () => {
    const calls: [string, Record<string, unknown> | undefined][] = [];
    const logger: Logger = { info() {}, error: (m, f) => void calls.push([m, f]) };
    createLoggingErrorReporter(logger).capture(new TypeError("boom"), { route: "/x" });
    expect(calls).toEqual([
      ["captured error", { route: "/x", name: "TypeError", message: "boom" }],
    ]);
  });

  it("handles non-Error values", () => {
    const calls: Record<string, unknown>[] = [];
    const logger: Logger = { info() {}, error: (_m, f) => void calls.push(f ?? {}) };
    createLoggingErrorReporter(logger).capture("oops");
    expect(calls[0]).toEqual({ name: "string", message: "oops" });
  });
});

describe("composeErrorReporters", () => {
  it("calls every reporter even if one throws", () => {
    const seen: unknown[] = [];
    const bad: ErrorReporter = {
      capture() {
        throw new Error("down");
      },
    };
    const good: ErrorReporter = { capture: (e) => void seen.push(e) };
    const err = new Error("x");
    expect(() => {
      composeErrorReporters(bad, good).capture(err);
    }).not.toThrow();
    expect(seen).toEqual([err]);
  });
});
