import { describe, expect, it } from "vitest";
import type { Coordinates, Place } from "../domain/place.js";
import { PlacesUnavailableError, type Geocoding } from "../application/ports.js";
import { LinkMapResolver } from "./map-links.js";

const GOOGLE_PLACE =
  "https://www.google.com/maps/place/Fushimi+Inari+Taisha/@34.9671,135.7727,17z/data=!3m1!4b1";

type Searched = { query: string; limit: number };

function fakeGeocoding(opts: { reverse?: Place | null; fail?: boolean } = {}) {
  const searched: Searched[] = [];
  const reversed: Coordinates[] = [];
  const found: Place = {
    name: "Rua Augusta",
    address: "Lisboa, Portugal",
    lat: 38.7107,
    lng: -9.1393,
    source: "search",
    ref: "osm:W:1",
  };
  const geocoding: Geocoding = {
    search(query, o) {
      searched.push({ query, limit: o.limit });
      if (opts.fail) return Promise.reject(new PlacesUnavailableError());
      return Promise.resolve(query.includes("nada") ? [] : [found]);
    },
    reverse(at) {
      reversed.push(at);
      if (opts.fail) return Promise.reject(new PlacesUnavailableError());
      return Promise.resolve(opts.reverse ?? null);
    },
  };
  return { geocoding, searched, reversed };
}

/** `fetch` falso: cada URL pedida se anota; `routes` da la respuesta de cada una. */
function fakeFetch(routes: Record<string, Response | (() => Response)> = {}) {
  const requested: string[] = [];
  const inits: Array<RequestInit | undefined> = [];
  const impl = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();
    requested.push(url);
    inits.push(init);
    const route = routes[url];
    if (!route) return Promise.resolve(new Response("not found", { status: 404 }));
    return Promise.resolve(typeof route === "function" ? route() : route);
  }) as typeof fetch;
  return { impl, requested, inits };
}

const redirect = (to: string) => () =>
  new Response(null, { status: 302, headers: { location: to } });

function setup(routes: Record<string, Response | (() => Response)> = {}, geo = fakeGeocoding()) {
  const f = fakeFetch(routes);
  const resolver = new LinkMapResolver({ fetch: f.impl, geocoding: geo.geocoding });
  return { resolver, fetch: f, geo };
}

describe("LinkMapResolver: Google Maps links", () => {
  it("reads @lat,lng and the name from /place/", async () => {
    const { resolver, fetch } = setup();
    expect(await resolver.resolve(GOOGLE_PLACE)).toEqual({
      name: "Fushimi Inari Taisha",
      address: null,
      lat: 34.9671,
      lng: 135.7727,
      source: "link",
      ref: null,
    });
    expect(fetch.requested).toEqual([]);
  });

  it("reads query=lat,lng and names the point by reverse geocoding", async () => {
    const reverse: Place = {
      name: "楼門",
      address: "京都市, 日本",
      lat: 1,
      lng: 2,
      source: "search",
      ref: "osm:W:9",
    };
    const { resolver, geo } = setup({}, fakeGeocoding({ reverse }));
    const place = await resolver.resolve(
      "https://www.google.com/maps/search/?api=1&query=34.9671,135.7727",
    );
    expect(place).toEqual({
      name: "楼門",
      address: "京都市, 日本",
      lat: 34.9671,
      lng: 135.7727,
      source: "link",
      ref: null,
    });
    expect(geo.reversed).toEqual([{ lat: 34.9671, lng: 135.7727 }]);
  });

  it("names a bare point with its coordinates when reverse finds nothing or fails", async () => {
    const link = "https://www.google.com/maps?q=34.9671,135.7727";
    const empty = await setup().resolver.resolve(link);
    expect(empty).toMatchObject({ name: "34.96710, 135.77270", lat: 34.9671, lng: 135.7727 });
    const failing = await setup({}, fakeGeocoding({ fail: true })).resolver.resolve(link);
    expect(failing).toMatchObject({ name: "34.96710, 135.77270" });
  });

  it("prefers !3d!4d (the pin) over @ (the viewport)", async () => {
    const { resolver } = setup();
    const place = await resolver.resolve(
      "https://www.google.com/maps/place/Torii/@10,20,15z/data=!3m1!4b1!4m5!3m4!1s0x0:0x1!8m2!3d34.9671!4d135.7727",
    );
    expect(place).toMatchObject({ name: "Torii", lat: 34.9671, lng: 135.7727 });
  });

  it("accepts a link with only !3d!4d", async () => {
    const { resolver } = setup();
    const place = await resolver.resolve(
      "https://maps.google.com/maps/place/x/data=!3d34.9671!4d135.7727",
    );
    expect(place).toMatchObject({ lat: 34.9671, lng: 135.7727 });
  });

  it("finds the link inside shared text", async () => {
    const { resolver } = setup();
    const place = await resolver.resolve(`Mira este sitio ${GOOGLE_PLACE} te gustará`);
    expect(place).toMatchObject({ name: "Fushimi Inari Taisha", lat: 34.9671 });
  });

  it("searches by name when the link has no coordinates", async () => {
    const { resolver, geo } = setup();
    const place = await resolver.resolve("https://www.google.com/maps/place/Rua+Augusta");
    expect(geo.searched).toEqual([{ query: "Rua Augusta", limit: 1 }]);
    expect(place).toMatchObject({ name: "Rua Augusta", source: "link" });
  });

  it("rejects out-of-range coordinates", async () => {
    const { resolver } = setup();
    expect(await resolver.resolve("https://www.google.com/maps/@95,200,17z")).toBeNull();
  });
});

describe("LinkMapResolver: Apple Maps links", () => {
  it("reads ll and q", async () => {
    const { resolver } = setup();
    expect(
      await resolver.resolve("https://maps.apple.com/?ll=34.9671,135.7727&q=Fushimi%20Inari"),
    ).toEqual({
      name: "Fushimi Inari",
      address: null,
      lat: 34.9671,
      lng: 135.7727,
      source: "link",
      ref: null,
    });
  });

  it("searches the address when there are no coordinates", async () => {
    const { resolver, geo } = setup();
    const place = await resolver.resolve(
      "https://maps.apple.com/?address=Rua%20Augusta%2C%20Lisboa",
    );
    expect(geo.searched).toEqual([{ query: "Rua Augusta, Lisboa", limit: 1 }]);
    expect(place).toMatchObject({ lat: 38.7107, source: "link" });
  });

  it("propagates a provider failure", async () => {
    const { resolver } = setup({}, fakeGeocoding({ fail: true }));
    await expect(
      resolver.resolve("https://maps.apple.com/?address=Rua%20Augusta"),
    ).rejects.toBeInstanceOf(PlacesUnavailableError);
  });
});

describe("LinkMapResolver: short links and redirects", () => {
  const SHORT = "https://maps.app.goo.gl/abc";

  it("follows a short link by redirect", async () => {
    const { resolver, fetch } = setup({ [SHORT]: redirect(GOOGLE_PLACE) });
    expect(await resolver.resolve(SHORT)).toMatchObject({ lat: 34.9671, lng: 135.7727 });
    expect(fetch.requested).toEqual([SHORT]);
    expect(fetch.inits[0]?.redirect).toBe("manual");
  });

  it("follows goo.gl/maps", async () => {
    const { resolver } = setup({ "https://goo.gl/maps/xyz": redirect(GOOGLE_PLACE) });
    expect(await resolver.resolve("https://goo.gl/maps/xyz")).toMatchObject({ lat: 34.9671 });
  });

  it("gives null for a redirect outside the list, without requesting it", async () => {
    const { resolver, fetch } = setup({ [SHORT]: redirect("https://evil.example/") });
    expect(await resolver.resolve(SHORT)).toBeNull();
    expect(fetch.requested).toEqual([SHORT]);
  });

  it("gives null for a redirect to http or a non-maps Google path", async () => {
    const a = setup({ [SHORT]: redirect("http://www.google.com/maps/@1,2,3z") });
    expect(await a.resolver.resolve(SHORT)).toBeNull();
    const b = setup({ [SHORT]: redirect("https://www.google.com/search?q=1,2") });
    expect(await b.resolver.resolve(SHORT)).toBeNull();
  });

  it("allows 3 redirects but not 4", async () => {
    const hop = (n: number) => `https://maps.app.goo.gl/h${String(n)}`;
    const three = setup({
      [hop(0)]: redirect(hop(1)),
      [hop(1)]: redirect(hop(2)),
      [hop(2)]: redirect(GOOGLE_PLACE),
    });
    expect(await three.resolver.resolve(hop(0))).toMatchObject({ lat: 34.9671 });

    const four = setup({
      [hop(0)]: redirect(hop(1)),
      [hop(1)]: redirect(hop(2)),
      [hop(2)]: redirect(hop(3)),
      [hop(3)]: redirect(hop(4)),
      [hop(4)]: redirect(GOOGLE_PLACE),
    });
    expect(await four.resolver.resolve(hop(0))).toBeNull();
    expect(four.fetch.requested).not.toContain(hop(4));
  });

  it("gives null for a loop", async () => {
    const { resolver } = setup({ [SHORT]: redirect(SHORT) });
    expect(await resolver.resolve(SHORT)).toBeNull();
  });

  it("gives null when the short link does not redirect", async () => {
    const { resolver } = setup({ [SHORT]: new Response("ok", { status: 200 }) });
    expect(await resolver.resolve(SHORT)).toBeNull();
  });

  it("turns a failing fetch into PlacesUnavailableError", async () => {
    const resolver = new LinkMapResolver({
      fetch: () => Promise.reject(new Error("net")),
      geocoding: fakeGeocoding().geocoding,
    });
    await expect(resolver.resolve(SHORT)).rejects.toBeInstanceOf(PlacesUnavailableError);
  });
});

describe("LinkMapResolver: domains and plain text", () => {
  it.each([
    "https://evil.example/maps/@34.9671,135.7727,17z",
    "https://www.google.com.evil.example/maps/@34.9671,135.7727,17z",
    "https://evil.example/?u=https://www.google.com/maps/@1,2,3z",
    "http://www.google.com/maps/@34.9671,135.7727,17z",
    "https://www.google.com/search?q=34.9671,135.7727",
    "https://goo.gl/other/abc",
    "ftp://maps.apple.com/?ll=1,2",
  ])("rejects %s without fetching or searching", async (link) => {
    const { resolver, fetch, geo } = setup();
    expect(await resolver.resolve(link)).toBeNull();
    expect(fetch.requested).toEqual([]);
    expect(geo.searched).toEqual([]);
  });

  it("treats text that is not a link as an address to search", async () => {
    const { resolver, geo } = setup();
    const place = await resolver.resolve("  Rua Augusta, Lisboa ");
    expect(geo.searched).toEqual([{ query: "Rua Augusta, Lisboa", limit: 1 }]);
    expect(place).toMatchObject({ name: "Rua Augusta", source: "link" });
  });

  it("gives null for unrecognised text and for blank text", async () => {
    const { resolver } = setup();
    expect(await resolver.resolve("nada de nada")).toBeNull();
    expect(await resolver.resolve("   ")).toBeNull();
  });
});
