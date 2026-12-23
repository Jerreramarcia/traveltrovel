import { describe, expect, it } from "vitest";
import { files, photoInput, setupMedios, TRIP_ID } from "../testing/use-case-setup.js";
import { createMediosCleanup, handleAccountDeleted } from "./cleanup.js";
import { listPhotos, uploadPhoto } from "./photo-use-cases.js";

describe("MediosCleanup.deleteTripData", () => {
  it("borra las fotos del viaje y el prefijo trips/<viaje>/photos/", async () => {
    const { deps, tom, repo, storage } = setupMedios();
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    const other = files().image;
    await storage.put(`trips/${TRIP_ID}/bookings/b/f`, other, {
      contentType: "image/jpeg",
      size: other.byteLength,
    });
    await createMediosCleanup({ repo, storage }).deleteTripData(TRIP_ID);
    expect(await repo.find(p.id)).toBeNull();
    expect(storage.keys()).toEqual([`trips/${TRIP_ID}/bookings/b/f`]);
  });
});

describe("handleAccountDeleted", () => {
  it("deja sus fotos en el álbum con uploadedBy null", async () => {
    const { deps, ana, tom, repo, storage } = setupMedios();
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    await handleAccountDeleted({ repo }, { profileId: tom });
    const { photos } = await listPhotos(deps, ana, TRIP_ID, { limit: 10 });
    expect(photos.map((x) => [x.id, x.uploadedBy, x.mine])).toEqual([[p.id, null, false]]);
    expect(storage.keys()).toHaveLength(2);
  });
});
