import { describe, expect, it } from "vitest";
import { createWorkersGeocodingCache, createWorkersRequestGate } from "./workers-adapters.js";

describe("createWorkersRequestGate", () => {
  it("uses the fixed global key and reports success", async () => {
    const keys: string[] = [];
    const gate = createWorkersRequestGate({
      limit: ({ key }) => {
        keys.push(key);
        return Promise.resolve({ success: keys.length < 2 });
      },
    });
    expect(await gate.tryAcquire()).toBe(true);
    expect(await gate.tryAcquire()).toBe(false);
    expect(keys).toEqual(["geocoder", "geocoder"]);
  });
});

describe("createWorkersGeocodingCache", () => {
  it("is undefined when there is no Cache API", () => {
    expect(createWorkersGeocodingCache(undefined)).toBeUndefined();
  });

  it("stores with max-age and reads back through a synthetic URL", async () => {
    const stored = new Map<string, Response>();
    const cache = createWorkersGeocodingCache({
      match: (r) => Promise.resolve(stored.get(r.url)?.clone()),
      put: (r, res) => {
        stored.set(r.url, res);
        return Promise.resolve();
      },
    });
    await cache?.put("search?q=a", "[1]", 86400);
    expect([...stored.keys()]).toEqual(["https://geocoder-cache.internal/search?q=a"]);
    expect([...stored.values()][0]?.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(await cache?.get("search?q=a")).toBe("[1]");
    expect(await cache?.get("search?q=b")).toBeUndefined();
  });
});
