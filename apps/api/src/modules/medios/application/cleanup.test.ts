import { describe, expect, it } from "vitest";
import { files, photoInput, setupMedios, TRIP_ID, storeVideo } from "../testing/use-case-setup.js";
import { createMediosCleanup, handleAccountDeleted } from "./cleanup.js";
import { createMemory } from "./memory-use-cases.js";
import { listPhotos, uploadPhoto } from "./photo-use-cases.js";

describe("MediosCleanup.deleteTripData", () => {
  it("borra las fotos del viaje y y vídeos del viaje y los prefijos trips/<viaje>/photos/ y videos/", async () => {
    const { deps, tom, repo, videos, memories, storage } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, {
      id: "60000000-0000-4000-8000-000000000001",
      note: "x",
      dayNumber: 1,
      stopId: null,
      visibility: "group",
    });
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    const { view: v } = await storeVideo(deps, tom);
    const other = files().image;
    await storage.put(`trips/${TRIP_ID}/bookings/b/f`, other, {
      contentType: "image/jpeg",
      size: other.byteLength,
    });
    await createMediosCleanup({ repo, videos, memories, storage }).deleteTripData(TRIP_ID);
    expect(await memories.listByTrip(TRIP_ID)).toEqual([]);
    expect(await repo.find(p.id)).toBeNull();
    expect(await videos.find(v.id)).toBeNull();
    expect(storage.keys()).toEqual([`trips/${TRIP_ID}/bookings/b/f`]);
  });
});

describe("handleAccountDeleted", () => {
  it("deja sus fotos en el álbum con uploadedBy null", async () => {
    const { deps, ana, tom, repo, videos, memories, storage } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, {
      id: "60000000-0000-4000-8000-000000000001",
      note: "x",
      dayNumber: 1,
      stopId: null,
      visibility: "group",
    });
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    const { view: v } = await storeVideo(deps, tom);
    await handleAccountDeleted({ repo, videos, memories }, { profileId: tom });
    expect(
      (await memories.find("60000000-0000-4000-8000-000000000001"))?.authorProfileId,
    ).toBeNull();
    expect((await videos.find(v.id))?.uploadedBy).toBeNull();
    const { photos } = await listPhotos(deps, ana, TRIP_ID, { limit: 10 });
    expect(photos.map((x) => [x.id, x.uploadedBy, x.mine])).toEqual([[p.id, null, false]]);
    expect(storage.keys()).toHaveLength(4);
  });
});
