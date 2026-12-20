import { describe, expect, it } from "vitest";
import { LocalTimeZoneLookup } from "./tz-lookup.js";

const lookup = new LocalTimeZoneLookup();

describe("LocalTimeZoneLookup", () => {
  it("Kioto es Asia/Tokyo", () => {
    expect(lookup.zoneAt({ lat: 35.0116, lng: 135.7681 })).toBe("Asia/Tokyo");
  });

  it("Lisboa es Europe/Lisbon", () => {
    expect(lookup.zoneAt({ lat: 38.7223, lng: -9.1393 })).toBe("Europe/Lisbon");
  });

  it("mitad del Atlántico da una zona Etc/ válida para Intl", () => {
    const zone = lookup.zoneAt({ lat: 30, lng: -40 });
    expect(zone).toMatch(/^Etc\//);
    expect(() => new Intl.DateTimeFormat("en", { timeZone: zone })).not.toThrow();
  });
});
