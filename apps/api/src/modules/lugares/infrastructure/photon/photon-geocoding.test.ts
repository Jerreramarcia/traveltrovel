import { describe, expect, it } from "vitest";
import { describeGeocodingContract } from "../../application/geocoding.contract.js";
import { PlacesUnavailableError } from "../../application/ports.js";
import emptyFixture from "./fixtures/search-empty.json";
import fushimiFixture from "./fixtures/search-fushimi.json";
import reverseFixture from "./fixtures/reverse-fushimi.json";
import { PhotonGeocoding } from "./photon-geocoding.js";

const BASE_URL = "https://photon.test";
const USER_AGENT = "TravelTrovel/0.3.0";

const feature = (name: string, osmId: number, lon: number, lat: number) => ({
  type: "Feature",
  properties: { osm_type: "N", osm_id: osmId, name, city: "Madrid", country: "España" },
  geometry: { type: "Point", coordinates: [lon, lat] },
});
const plazaFixture = {
  type: "FeatureCollection",
  features: [
    feature("Plaza Mayor", 1, -3.7074, 40.4155),
    feature("Plaza de España", 2, -3.7122, 40.4233),
  ],
};

type Call = { url: URL; init: RequestInit | undefined };

/** `fetch` falso: sirve los fixtures según la consulta y respeta `limit`. */
function fixtureFetch(calls: Call[] = []): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    let body: { features: unknown[] } = emptyFixture;
    if (url.pathname === "/reverse")
      body = url.searchParams.get("lat") === "34.9671" ? reverseFixture : emptyFixture;
    else if (/plaza/i.test(url.searchParams.get("q") ?? "")) body = plazaFixture;
    else if (/fushimi/i.test(url.searchParams.get("q") ?? "")) body = fushimiFixture;
    const limit = Number(url.searchParams.get("limit") ?? "10");
    const features = url.pathname === "/api" ? body.features.slice(0, limit) : body.features;
    return Promise.resolve(Response.json({ ...body, features }));
  };
}

const make = (fetchImpl: typeof fetch, timeoutMs = 4000) =>
  new PhotonGeocoding({ baseUrl: BASE_URL, fetch: fetchImpl, userAgent: USER_AGENT, timeoutMs });

describeGeocodingContract("Photon", () => make(fixtureFetch()));

describe("PhotonGeocoding", () => {
  it("maps the Fushimi fixture to places", async () => {
    const [first] = await make(fixtureFetch()).search("fushimi inari", { limit: 3 });
    expect(first).toEqual({
      name: "伏見稲荷大社",
      address: "京都市, 日本",
      lat: 34.9675192,
      lng: 135.7797101,
      source: "search",
      ref: "osm:W:96291583",
    });
  });

  it("builds address from street, number, city and country", async () => {
    const second = (await make(fixtureFetch()).search("fushimi inari", { limit: 3 }))[1];
    expect(second?.address).toBe("十石橋, 京都市, 日本");
    expect(second?.ref).toMatch(/^osm:N:/);
  });

  it("uses street and number as name when there is no name, and skips nameless features", async () => {
    const fetchImpl = (() =>
      Promise.resolve(
        Response.json({
          features: [
            {
              properties: { osm_type: "N", osm_id: 7, street: "Rua Augusta", housenumber: "10" },
              geometry: { coordinates: [-9.1393, 38.7107] },
            },
            { properties: { osm_type: "N", osm_id: 8 }, geometry: { coordinates: [0, 0] } },
          ],
        }),
      )) as unknown as typeof fetch;
    const places = await make(fetchImpl).search("rua", { limit: 5 });
    expect(places).toEqual([
      {
        name: "Rua Augusta 10",
        address: "Rua Augusta 10",
        lat: 38.7107,
        lng: -9.1393,
        source: "search",
        ref: "osm:N:7",
      },
    ]);
  });

  it("sends q, limit, lang=default and the bias, with a generic User-Agent", async () => {
    const calls: Call[] = [];
    await make(fixtureFetch(calls)).search("fushimi inari", {
      limit: 3,
      near: { lat: 35, lng: 135 },
    });
    const { url, init } = calls[0] as Call;
    expect(url.origin + url.pathname).toBe("https://photon.test/api");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "fushimi inari",
      limit: "3",
      lang: "default",
      lat: "35",
      lon: "135",
    });
    expect(new Headers(init?.headers).get("user-agent")).toBe(USER_AGENT);
  });

  it("reverse returns the place at the point", async () => {
    const calls: Call[] = [];
    const place = await make(fixtureFetch(calls)).reverse({ lat: 34.9671, lng: 135.7727 });
    expect(place?.name).toBe("楼門");
    expect(place?.ref).toBe("osm:W:105449733");
    expect(calls[0]?.url.pathname).toBe("/reverse");
    expect(calls[0]?.url.searchParams.get("lon")).toBe("135.7727");
    expect(calls[0]?.url.searchParams.get("lang")).toBe("default");
  });

  it("reverse gives null when Photon finds nothing", async () => {
    expect(await make(fixtureFetch()).reverse({ lat: 1, lng: 1 })).toBeNull();
  });

  describe("provider failures", () => {
    const search = (fetchImpl: typeof fetch, timeoutMs?: number) =>
      make(fetchImpl, timeoutMs).search("fushimi", { limit: 3 });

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
});
