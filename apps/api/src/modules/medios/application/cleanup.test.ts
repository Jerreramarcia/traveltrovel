import { describe, expect, it } from "vitest";
import {
  files,
  photoInput,
  setupMedios,
  TRIP_ID,
  videoFiles,
  videoInput,
} from "../testing/use-case-setup.js";
import { uploadVideo } from "./video-use-cases.js";
import { createMediosCleanup, handleAccountDeleted } from "./cleanup.js";
import { listPhotos, uploadPhoto } from "./photo-use-cases.js";

describe("MediosCleanup.deleteTripData", () => {
  it("borra las fotos del viaje y y vídeos del viaje y los prefijos trips/<viaje>/photos/ y videos/", async () => {
    const { deps, tom, repo, videos, storage } = setupMedios();
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    const v = await uploadVideo(deps, tom, TRIP_ID, videoInput(), videoFiles());
    const other = files().image;
    await storage.put(`trips/${TRIP_ID}/bookings/b/f`, other, {
      contentType: "image/jpeg",
      size: other.byteLength,
    });
    await createMediosCleanup({ repo, videos, storage }).deleteTripData(TRIP_ID);
    expect(await repo.find(p.id)).toBeNull();
    expect(await videos.find(v.id)).toBeNull();
    expect(storage.keys()).toEqual([`trips/${TRIP_ID}/bookings/b/f`]);
  });
});

describe("handleAccountDeleted", () => {
  it("deja sus fotos en el álbum con uploadedBy null", async () => {
    const { deps, ana, tom, repo, videos, storage } = setupMedios();
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    const v = await uploadVideo(deps, tom, TRIP_ID, videoInput(), videoFiles());
    await handleAccountDeleted({ repo, videos }, { profileId: tom });
    expect((await videos.find(v.id))?.uploadedBy).toBeNull();
    const { photos } = await listPhotos(deps, ana, TRIP_ID, { limit: 10 });
    expect(photos.map((x) => [x.id, x.uploadedBy, x.mine])).toEqual([[p.id, null, false]]);
    expect(storage.keys()).toHaveLength(4);
  });
});
