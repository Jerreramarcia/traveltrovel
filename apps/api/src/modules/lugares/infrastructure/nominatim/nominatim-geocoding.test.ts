import { describe, expect, it } from "vitest";
import { describeGeocodingContract } from "../../application/geocoding.contract.js";
import { PlacesUnavailableError } from "../../application/ports.js";
import emptyFixture from "./fixtures/search-empty.json";
import fushimiFixture from "./fixtures/search-fushimi.json";
import reverseFixture from "./fixtures/reverse-fushimi.json";
import reverseEmptyFixture from "./fixtures/reverse-empty.json";
import {
  InMemoryGeocodingCache,
  LruGeocodingCache,
  NominatimGeocoding,
  type GeocodingCache,
  type RequestGate,
} from "./nominatim-geocoding.js";

const BASE_URL = "https://nominatim.test";
const USER_AGENT = "TravelTrovel/0.3.0 (+https://github.com/Jerreramarcia/traveltrovel)";

const item = (name: string, osmId: number, lon: string, lat: string) => ({
  osm_type: "node",
  osm_id: osmId,
  lat,
  lon,
  name,
  display_name: `${name}, Madrid, España`,
  address: { city: "Madrid", country: "España" },
});
const plazaFixture = [
  item("Plaza Mayor", 1, "-3.7074", "40.4155"),
  item("Plaza de España", 2, "-3.7122", "40.4233"),
];

type Call = { url: URL; init: RequestInit | undefined };

/** `fetch` falso: sirve los fixtures según la consulta y respeta `limit`. */
function fixtureFetch(calls: Call[] = []): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === "/reverse") {
      return Promise.resolve(
        Response.json(
          url.searchParams.get("lat") === "34.9671" ? reverseFixture : reverseEmptyFixture,
        ),
      );
    }
    let body: unknown[] = emptyFixture;
    const q = url.searchParams.get("q") ?? "";
    if (/plaza/i.test(q)) body = plazaFixture;
    else if (/fushimi/i.test(q)) body = fushimiFixture;
    const limit = Number(url.searchParams.get("limit") ?? "10");
    return Promise.resolve(Response.json(body.slice(0, limit)));
  };
}

const open: RequestGate = { tryAcquire: () => Promise.resolve(true) };

const make = (
  fetchImpl: typeof fetch,
  extra: {
    timeoutMs?: number;
    gate?: RequestGate;
    cache?: GeocodingCache;
    memory?: GeocodingCache;
  } = {},
) =>
  new NominatimGeocoding({
    baseUrl: BASE_URL,
    fetch: fetchImpl,
    userAgent: USER_AGENT,
    timeoutMs: extra.timeoutMs ?? 4000,
    gate: extra.gate ?? open,
    ...(extra.cache ? { cache: extra.cache } : {}),
    ...(extra.memory ? { memory: extra.memory } : {}),
  });

describeGeocodingContract("Nominatim", () => make(fixtureFetch()));

describe("NominatimGeocoding", () => {
  it("maps the Fushimi fixture to places", async () => {
    const [first] = await make(fixtureFetch()).search("fushimi inari", { limit: 3 });
    expect(first).toEqual({
      name: "伏見稲荷大社",
      address: "深草藪之内町, 京都市, 日本",
      lat: 34.9675192,
      lng: 135.7797101,
      source: "search",
      ref: "osm:W:96291583",
    });
  });

  it("uses the first part of display_name when there is no name, and builds the street line", async () => {
    const second = (await make(fixtureFetch()).search("fushimi inari", { limit: 3 }))[1];
    expect(second).toEqual({
      name: "稲荷山",
      address: "稲荷山 12, 本町, 京都市, 日本",
      lat: 34.9660001,
      lng: 135.7700002,
      source: "search",
      ref: "osm:N:5551212",
    });
  });

  it("skips a bad item instead of failing the whole response", async () => {
    const fetchImpl = (() =>
      Promise.resolve(
        Response.json([
          { osm_type: "node", osm_id: 1, lat: "no", lon: "0", display_name: "Roto" },
          { osm_type: "node", osm_id: 2, lat: "95", lon: "0", display_name: "Fuera" },
          { hello: "world" },
          item("Bueno", 3, "-9.1", "38.7"),
        ]),
      )) as unknown as typeof fetch;
    const places = await make(fetchImpl).search("x", { limit: 5 });
    expect(places.map((p) => p.name)).toEqual(["Bueno"]);
  });

  it("sends q, format, limit, addressdetails and a bounded=0 viewbox around near, with the policy User-Agent and no Accept-Language", async () => {
    const calls: Call[] = [];
    await make(fixtureFetch(calls)).search("fushimi inari", {
      limit: 3,
      near: { lat: 35, lng: 135 },
    });
    const { url, init } = calls[0] as Call;
    expect(url.origin + url.pathname).toBe("https://nominatim.test/search");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "fushimi inari",
      format: "jsonv2",
      limit: "3",
      addressdetails: "1",
      viewbox: "134,36,136,34",
      bounded: "0",
    });
    const headers = new Headers(init?.headers);
    expect(headers.get("user-agent")).toBe(USER_AGENT);
    expect(headers.has("accept-language")).toBe(false);
  });

  it.each([
    [{ lat: 89.5, lng: 0 }, "-1,90,1,88.5"],
    [{ lat: -89.5, lng: 0 }, "-1,-88.5,1,-90"],
    [{ lat: 0, lng: 179.8 }, "178.8,1,180,-1"],
    [{ lat: 0, lng: -179.8 }, "-180,1,-178.8,-1"],
  ])("clamps the viewbox to valid coordinates near %j", async (near, viewbox) => {
    const calls: Call[] = [];
    await make(fixtureFetch(calls)).search("x", { limit: 1, near });
    expect((calls[0] as Call).url.searchParams.get("viewbox")).toBe(viewbox);
  });

  it("omits the viewbox without near", async () => {
    const calls: Call[] = [];
    await make(fixtureFetch(calls)).search("fushimi", { limit: 3 });
    const params = (calls[0] as Call).url.searchParams;
    expect(params.has("viewbox")).toBe(false);
    expect(params.has("bounded")).toBe(false);
  });

  it("reverse returns the place at the point", async () => {
    const calls: Call[] = [];
    const place = await make(fixtureFetch(calls)).reverse({ lat: 34.9671, lng: 135.7727 });
    expect(place?.name).toBe("楼門");
    expect(place?.ref).toBe("osm:W:105449733");
    const { url } = calls[0] as Call;
    expect(url.pathname).toBe("/reverse");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      lat: "34.9671",
      lon: "135.7727",
      format: "jsonv2",
      zoom: "18",
      addressdetails: "1",
    });
  });

  it("reverse gives null when Nominatim answers an error object", async () => {
    expect(await make(fixtureFetch()).reverse({ lat: 1, lng: 1 })).toBeNull();
  });

  describe("provider failures", () => {
    const search = (fetchImpl: typeof fetch, timeoutMs?: number) =>
      make(fetchImpl, timeoutMs ? { timeoutMs } : {}).search("fushimi", { limit: 3 });

    it("times out when fetch never answers", async () => {
      const hang = (() => new Promise<Response>(() => undefined)) as typeof fetch;
      await expect(search(hang, 20)).rejects.toBeInstanceOf(PlacesUnavailableError);
    });

    it("fails on a 429", async () => {
      const f = (() => Promise.resolve(new Response("slow down", { status: 429 }))) as typeof fetch;
      await expect(search(f)).rejects.toBeInstanceOf(PlacesUnavailableError);
    });

    it("fails on a non-JSON body", async () => {
      const f = (() => Promise.resolve(new Response("<html>"))) as typeof fetch;
      await expect(search(f)).rejects.toBeInstanceOf(PlacesUnavailableError);
    });

    it("fails on JSON of an unexpected shape", async () => {
      const f = (() => Promise.resolve(Response.json({ hello: "world" }))) as typeof fetch;
      await expect(search(f)).rejects.toBeInstanceOf(PlacesUnavailableError);
    });

    it("fails when fetch throws, without leaking the query or coordinates", async () => {
      const f = (() => Promise.reject(new Error("boom lat=34.9671"))) as typeof fetch;
      const error = await make(f)
        .reverse({ lat: 34.9671, lng: 135.7727 })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PlacesUnavailableError);
      expect((error as Error).message).not.toMatch(/34\.9671|135\.7727/);
    });
  });

  describe("global rate gate", () => {
    it("fails with PlacesUnavailableError, without calling fetch, when the gate is closed", async () => {
      const calls: Call[] = [];
      const closed: RequestGate = { tryAcquire: () => Promise.resolve(false) };
      const geocoding = make(fixtureFetch(calls), { gate: closed });
      await expect(geocoding.search("fushimi", { limit: 3 })).rejects.toBeInstanceOf(
        PlacesUnavailableError,
      );
      await expect(geocoding.reverse({ lat: 1, lng: 1 })).rejects.toBeInstanceOf(
        PlacesUnavailableError,
      );
      expect(calls).toHaveLength(0);
    });
  });

  describe("cache", () => {
    const countingGate = () => {
      const gate = { count: 0, tryAcquire: () => Promise.resolve(++gate.count > 0) };
      return gate;
    };

    it("serves a repeated search from the cache, normalised, without the gate or fetch", async () => {
      const calls: Call[] = [];
      const gate = countingGate();
      const geocoding = make(fixtureFetch(calls), { gate, cache: new InMemoryGeocodingCache() });
      const first = await geocoding.search("Fushimi  Inari ", { limit: 3 });
      const second = await geocoding.search("fushimi inari", { limit: 3 });
      expect(second).toEqual(first);
      expect(calls).toHaveLength(1);
      expect(gate.count).toBe(1);
    });

    it("a different limit or bias is a different entry", async () => {
      const calls: Call[] = [];
      const geocoding = make(fixtureFetch(calls), { cache: new InMemoryGeocodingCache() });
      await geocoding.search("fushimi", { limit: 3 });
      await geocoding.search("fushimi", { limit: 2 });
      await geocoding.search("fushimi", { limit: 3, near: { lat: 35, lng: 135 } });
      expect(calls).toHaveLength(3);
    });

    it("never caches reverse: the point may be the person's location", async () => {
      const calls: Call[] = [];
      const cache = new InMemoryGeocodingCache();
      const memory = new InMemoryGeocodingCache();
      const geocoding = make(fixtureFetch(calls), { cache, memory });
      await geocoding.reverse({ lat: 34.9671, lng: 135.7727 });
      await geocoding.reverse({ lat: 34.9671, lng: 135.7727 });
      expect(calls).toHaveLength(2);
      expect(await cache.get("reverse?lat=34.9671&lon=135.7727")).toBeUndefined();
      expect(await memory.get("reverse?lat=34.9671&lon=135.7727")).toBeUndefined();
    });

    it("serves a search from the in-isolate memory first, without the gate, the shared cache or fetch", async () => {
      const calls: Call[] = [];
      const gate = countingGate();
      const memory = new LruGeocodingCache(10, 60);
      const shared = new InMemoryGeocodingCache();
      const first = await make(fixtureFetch(calls), { gate, memory, cache: shared }).search(
        "fushimi",
        { limit: 3 },
      );
      // Otra instancia con una caché compartida que falla: responde solo la memoria.
      const broken: GeocodingCache = {
        get: () => Promise.reject(new Error("down")),
        put: () => Promise.reject(new Error("down")),
      };
      const second = await make(fixtureFetch(calls), { gate, memory, cache: broken }).search(
        "fushimi",
        { limit: 3 },
      );
      expect(second).toEqual(first);
      expect(calls).toHaveLength(1);
      expect(gate.count).toBe(1);
    });

    it("fills the memory from a shared-cache hit", async () => {
      const calls: Call[] = [];
      const shared = new InMemoryGeocodingCache();
      const warm = make(fixtureFetch(calls), { cache: shared });
      await warm.search("fushimi", { limit: 3 });
      const memory = new LruGeocodingCache(10, 60);
      await make(fixtureFetch(calls), { memory, cache: shared }).search("fushimi", { limit: 3 });
      expect(await memory.get("search?q=fushimi&limit=3")).toBeDefined();
      expect(calls).toHaveLength(1);
    });

    it("does not cache failures", async () => {
      let fail = true;
      const f = ((input: RequestInfo | URL, init?: RequestInit) =>
        fail
          ? Promise.resolve(new Response("x", { status: 500 }))
          : fixtureFetch()(input, init)) as typeof fetch;
      const geocoding = make(f, { cache: new InMemoryGeocodingCache() });
      await expect(geocoding.search("fushimi", { limit: 3 })).rejects.toBeInstanceOf(
        PlacesUnavailableError,
      );
      fail = false;
      expect(await geocoding.search("fushimi", { limit: 3 })).toHaveLength(2);
    });

    it("keeps working when the cache throws", async () => {
      const broken: GeocodingCache = {
        get: () => Promise.reject(new Error("cache down")),
        put: () => Promise.reject(new Error("cache down")),
      };
      const places = await make(fixtureFetch(), { cache: broken }).search("fushimi", { limit: 3 });
      expect(places).toHaveLength(2);
    });
  });
});

describe("LruGeocodingCache", () => {
  it("evicts the least recently used entry beyond the maximum", async () => {
    const lru = new LruGeocodingCache(2, 60);
    await lru.put("a", "1");
    await lru.put("b", "2");
    await lru.get("a");
    await lru.put("c", "3");
    expect(await lru.get("b")).toBeUndefined();
    expect(await lru.get("a")).toBe("1");
    expect(await lru.get("c")).toBe("3");
  });

  it("expires entries after the TTL", async () => {
    let now = 0;
    const lru = new LruGeocodingCache(5, 60, () => now);
    await lru.put("a", "1");
    now = 59_000;
    expect(await lru.get("a")).toBe("1");
    now = 61_000;
    expect(await lru.get("a")).toBeUndefined();
  });
});
