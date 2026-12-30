import type { UploadEntry } from "../../medios";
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

describe("unanswered", () => {
  it("counts the uploaded ones of the plan's stops that are not in the selection", () => {
    const entries = [
      entry("waiting", "done", "s1"),
      entry("uploading", "uploading", "s1"),
      entry("chosen", "done", "s1"),
      entry("blurred", "done", "s1"),
      entry("removed-stop", "done", "s2"),
    ];
    expect(unanswered(draft, entries).map((one) => one.id)).toEqual(["waiting"]);
  });
});
