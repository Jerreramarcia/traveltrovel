import { describe, expect, it } from "vitest";
import {
  files,
  photoInput,
  setupMedios,
  TRIP_ID,
  storeVideo,
  videoInput,
} from "../testing/use-case-setup.js";
import { createMediosCleanup, createUploadedMedia, handleAccountDeleted } from "./cleanup.js";
import type { MemoryRepository } from "./memory-repository.js";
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
    await handleAccountDeleted({ repo, videos, memories, storage }, { profileId: tom });
    expect(
      (await memories.find("60000000-0000-4000-8000-000000000001"))?.authorProfileId,
    ).toBeNull();
    expect((await videos.find(v.id))?.uploadedBy).toBeNull();
    const { photos } = await listPhotos(deps, ana, TRIP_ID, { limit: 10 });
    expect(photos.map((x) => [x.id, x.uploadedBy, x.mine])).toEqual([[p.id, null, false]]);
    expect(storage.keys()).toHaveLength(4);
  });

  it("borra los recuerdos private de la cuenta con sus fotos y vídeos (filas y ficheros) y conserva los del grupo", async () => {
    const { deps, tom, ana, repo, videos, memories, storage } = setupMedios();
    const memory = (id: string, visibility: "group" | "private") => ({
      id,
      note: "x",
      dayNumber: 1,
      stopId: null,
      visibility,
    });
    const PRIVATE = "60000000-0000-4000-8000-0000000000a1";
    const GROUP = "60000000-0000-4000-8000-0000000000a2";
    const ANA_PRIVATE = "60000000-0000-4000-8000-0000000000a3";
    await createMemory(deps, tom, TRIP_ID, memory(PRIVATE, "private"));
    await createMemory(deps, tom, TRIP_ID, memory(GROUP, "group"));
    await createMemory(deps, ana, TRIP_ID, memory(ANA_PRIVATE, "private"));
    const secret = await uploadPhoto(
      deps,
      tom,
      TRIP_ID,
      photoInput({ memoryId: PRIVATE }),
      files(),
    );
    const kept = await uploadPhoto(deps, tom, TRIP_ID, photoInput({ memoryId: GROUP }), files(1));
    const anas = await uploadPhoto(
      deps,
      ana,
      TRIP_ID,
      photoInput({ memoryId: ANA_PRIVATE }),
      files(2),
    );
    const video = videoInput({ memoryId: PRIVATE });
    // Un recuerdo lleva fotos o un vídeo: el vídeo va a otro recuerdo private de Tom.
    const PRIVATE_VIDEO = "60000000-0000-4000-8000-0000000000a4";
    await createMemory(deps, tom, TRIP_ID, memory(PRIVATE_VIDEO, "private"));
    video.memoryId = PRIVATE_VIDEO;
    await storeVideo(deps, tom, {}, video);
    expect(storage.keys()).toHaveLength(8);

    await handleAccountDeleted({ repo, videos, memories, storage }, { profileId: tom });

    expect(await memories.find(PRIVATE)).toBeNull();
    expect(await memories.find(PRIVATE_VIDEO)).toBeNull();
    expect(await repo.find(secret.id)).toBeNull();
    expect(await videos.find(video.id)).toBeNull();
    expect((await memories.find(GROUP))?.authorProfileId).toBeNull();
    expect((await repo.find(kept.id))?.uploadedBy).toBeNull();
    expect(await memories.find(ANA_PRIVATE)).not.toBeNull();
    expect(await repo.find(anas.id)).not.toBeNull();
    // Solo quedan los ficheros de las dos fotos que siguen.
    expect(storage.keys()).toHaveLength(4);
  });

  it("si un recuerdo private no se puede borrar, sigue con los demás, olvida la cuenta igual y avisa del fallo", async () => {
    const { deps, tom, repo, videos, memories, storage } = setupMedios();
    const memory = (id: string, visibility: "group" | "private") => ({
      id,
      note: "x",
      dayNumber: 1,
      stopId: null,
      visibility,
    });
    const BROKEN = "60000000-0000-4000-8000-0000000000b1";
    const OTHER = "60000000-0000-4000-8000-0000000000b2";
    const GROUP = "60000000-0000-4000-8000-0000000000b3";
    await createMemory(deps, tom, TRIP_ID, memory(BROKEN, "private"));
    await createMemory(deps, tom, TRIP_ID, memory(OTHER, "private"));
    await createMemory(deps, tom, TRIP_ID, memory(GROUP, "group"));
    const kept = await uploadPhoto(deps, tom, TRIP_ID, photoInput({ memoryId: GROUP }), files(1));
    const failing: MemoryRepository = {
      insert: (m) => memories.insert(m),
      find: (id) => memories.find(id),
      update: (id, changes, at) => memories.update(id, changes, at),
      delete: (id) =>
        id === BROKEN ? Promise.reject(new Error("base caída")) : memories.delete(id),
      listByTrip: (tripId) => memories.listByTrip(tripId),
      listByAuthor: (profileId) => memories.listByAuthor(profileId),
      forgetProfile: (profileId) => memories.forgetProfile(profileId),
      deleteTripData: (tripId) => memories.deleteTripData(tripId),
    };

    await expect(
      handleAccountDeleted({ repo, videos, memories: failing, storage }, { profileId: tom }),
    ).rejects.toThrow("base caída");

    expect(await memories.find(OTHER)).toBeNull();
    expect((await memories.find(GROUP))?.authorProfileId).toBeNull();
    expect((await repo.find(kept.id))?.uploadedBy).toBeNull();
  });
});

describe("createUploadedMedia", () => {
  it("da los ids de las fotos y los vídeos que subió una cuenta, y nada tras olvidarla", async () => {
    const { deps, ana, tom, repo, videos, memories, storage } = setupMedios();
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    const { view: v } = await storeVideo(deps, tom);
    await uploadPhoto(deps, ana, TRIP_ID, photoInput(), files());
    const uploaded = createUploadedMedia({ repo, videos });
    expect((await uploaded.idsOf(tom)).sort()).toEqual([p.id, v.id].sort());
    await handleAccountDeleted({ repo, videos, memories, storage }, { profileId: tom });
    expect(await uploaded.idsOf(tom)).toEqual([]);
  });
});
