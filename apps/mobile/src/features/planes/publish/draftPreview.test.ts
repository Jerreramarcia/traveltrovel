import "../../../lib/i18n";
import type { MediaItem } from "../../medios";
import type { Item } from "./album";
import { draftToPlanView } from "./draftPreview";
import { draftFixture, TRIP_KYOTO } from "./testing";
import { orderedMedia } from "../planMedia";
import { stopId } from "../testing";
import type { Trip } from "../../viajes";

const media = (source: Item["source"], size: "thumb" | "full"): MediaItem => ({
  id: source.mediaId,
  kind: source.mediaId === "v" ? "video" : "photo",
  source: { uri: `${source.kind}:${source.mediaId}:${size}` },
});

const pick = (stop: number, mediaId: string, position: number, kind: "trip" | "plan" = "trip") => ({
  stopId: stopId(stop),
  source: { kind, mediaId },
  position,
  people: "none" as const,
});

const trip = { id: TRIP_KYOTO, destination: { name: "Kioto" }, timeZone: "Asia/Tokyo" } as Trip;

describe("draftToPlanView", () => {
  const draft = draftFixture({
    selection: [
      pick(3, "f", 0),
      pick(1, "b", 1),
      pick(1, "a", 0, "plan"),
      pick(1, "v", 2),
      pick(2, "d", 1),
      pick(2, "c", 0),
      pick(99, "huerfana", 0),
    ],
  });

  it("da las 3 paradas, la portada elegida y las fotos en su orden", () => {
    const view = draftToPlanView(draft, media, trip);
    expect(view.itinerary.flatMap((day) => day.stops).map((stop) => stop.name)).toEqual([
      "Desayuno en Nishiki",
      "Santuario Yasaka",
      "Cena en Pontocho",
    ]);
    expect(view).toMatchObject({ title: "Kioto en 3 días", city: "Kioto", days: 2, stops: 3 });
    expect(orderedMedia(view).map((one) => one.media.id)).toEqual(["a", "b", "v", "c", "d", "f"]);
    expect(view.cover?.id).toBe("a");
    expect(view.media.find((one) => one.id === "v")?.kind).toBe("video");
    expect(view.sources?.["a"]).toEqual({
      thumb: { uri: "plan:a:thumb" },
      full: { uri: "plan:a:full" },
    });
  });

  it("una parada sin precio no se da por gratis", () => {
    const incomplete = draftFixture();
    const first = incomplete.itinerary[0]?.stops[0];
    if (first !== undefined) first.priceLevel = null;
    expect(draftToPlanView(incomplete, media, null).unpriced).toEqual([stopId(1)]);
  });
});
