import type { UploadEntry } from "../../medios";
import type { Trip } from "../../viajes";
import { draftFixture } from "./testing";
import { unanswered } from "./unanswered";

const entry = (id: string, status: UploadEntry["status"], stopId: string) =>
  ({ id, status, target: { kind: "tripPhoto", stopId } }) as UploadEntry;

const draft = draftFixture({
  selection: [
    { stopId: "x", source: { kind: "trip", mediaId: "chosen" }, position: 0, people: "none" },
    { stopId: "x", source: { kind: "plan", mediaId: "copy" }, position: 1, people: "blurred" },
  ],
  blurredCopies: [{ mediaId: "copy", blurredFrom: "blurred" }],
});
for (const stop of draft.itinerary.flatMap((day) => day.stops)) stop.sourceStopId = "s1";

const trip = {
  days: [
    {
      dayNumber: 1,
      stops: ["s1", "s2"].map((id) => ({ id, place: { name: id, lat: 0, lng: 0 } })),
    },
  ],
} as unknown as Trip;

describe("unanswered", () => {
  it("counts the uploaded ones of the plan's stops that are not in the selection", () => {
    const entries = [
      entry("waiting", "done", "s1"),
      entry("uploading", "uploading", "s1"),
      entry("chosen", "done", "s1"),
      entry("blurred", "done", "s1"),
      entry("removed-stop", "done", "s2"),
    ];
    expect(unanswered(draft, trip, entries).map((one) => one.id)).toEqual(["waiting"]);
  });

  it("never counts what no stop of the plan can answer, even in an old draft", () => {
    const old = draftFixture();
    for (const stop of old.itinerary.flatMap((day) => day.stops)) stop.name = "otra cosa";
    expect(unanswered(old, trip, [entry("removed-stop", "done", "s2")])).toEqual([]);
    expect(unanswered(draft, null, [entry("waiting", "done", "s1")])).toEqual([]);
  });
});
