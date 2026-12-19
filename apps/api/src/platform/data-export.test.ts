import { describe, expect, it } from "vitest";
import { createDataExportRegistry } from "./data-export.js";

const ctx = { profileId: "p-1", authId: "a-1" };

describe("DataExportRegistry", () => {
  it("collects every section by name, passing the context", async () => {
    const registry = createDataExportRegistry();
    registry.register("uno", (c) => Promise.resolve({ profileId: c.profileId }));
    registry.register("dos", (c) => Promise.resolve([c.authId]));
    expect(await registry.collect(ctx)).toEqual({
      uno: { profileId: "p-1" },
      dos: ["a-1"],
    });
  });

  it("collects nothing when no module registered", async () => {
    expect(await createDataExportRegistry().collect(ctx)).toEqual({});
  });

  it("rejects registering the same section twice", () => {
    const registry = createDataExportRegistry();
    registry.register("uno", () => Promise.resolve(1));
    expect(() => {
      registry.register("uno", () => Promise.resolve(2));
    }).toThrow(/uno/);
  });

  it("propagates the failure of a section", async () => {
    const registry = createDataExportRegistry();
    registry.register("roto", () => Promise.reject(new Error("boom")));
    await expect(registry.collect(ctx)).rejects.toThrow("boom");
  });
});
