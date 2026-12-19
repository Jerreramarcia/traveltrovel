import { describe, expect, it } from "vitest";
import type { ErrorReporter } from "../../../platform/observability.js";
import { getSystemStatus } from "./get-system-status.js";
import type { SettingsRepository } from "./settings-repository.js";

function fakeReporter() {
  const captured: unknown[] = [];
  const errorReporter: ErrorReporter = {
    capture: (e) => {
      captured.push(e);
    },
  };
  return { errorReporter, captured };
}

function fakeSettings(value: string | null, failure?: Error): SettingsRepository {
  return {
    getMinAppVersion: () => (failure ? Promise.reject(failure) : Promise.resolve(value)),
  };
}

describe("getSystemStatus", () => {
  it("reports ok with the stored min version", async () => {
    const { errorReporter } = fakeReporter();
    const result = await getSystemStatus({
      settings: fakeSettings("0.1.0"),
      environment: "local",
      errorReporter,
    });
    expect(result).toEqual({ status: "ok", minAppVersion: "0.1.0", environment: "local" });
  });

  it("reports degraded and captures the error when the repository fails", async () => {
    const { errorReporter, captured } = fakeReporter();
    const boom = new Error("db down");
    const result = await getSystemStatus({
      settings: fakeSettings("0.1.0", boom),
      environment: "local",
      errorReporter,
    });
    expect(result).toEqual({ status: "degraded", minAppVersion: null, environment: "local" });
    expect(captured).toEqual([boom]);
  });
});
