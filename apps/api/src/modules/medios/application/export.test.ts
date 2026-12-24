import { describe, expect, it } from "vitest";
import { createDataExportRegistry } from "../../../platform/data-export.js";
import {
  photoInput,
  setupMedios,
  STOP_ID,
  storePhoto,
  storeVideo,
  TRIP_ID,
  videoFiles,
  videoInput,
} from "../testing/use-case-setup.js";
import { registerPhotoExport } from "./export.js";
import { createMemory } from "./memory-use-cases.js";
import { createVideo } from "./video-use-cases.js";

describe("exportación de medios", () => {
  it("incluye fotos, vídeos listos y recuerdos de la persona; los vídeos pendientes no", async () => {
    const { deps, tom, ana } = setupMedios();
    const registry = createDataExportRegistry();
    registerPhotoExport(registry, {
      repo: deps.repo,
      videos: deps.videos,
      memories: deps.memories,
    });
    const photo = await storePhoto(deps, tom, photoInput());
    const ready = videoInput();
    await storeVideo(deps, tom, {}, ready);
    await createVideo(deps, tom, TRIP_ID, videoInput(), videoFiles().poster);
    await createMemory(deps, tom, TRIP_ID, {
      id: "60000000-0000-4000-8000-000000000001",
      note: "Nota mía",
      dayNumber: 2,
      stopId: STOP_ID,
      visibility: "private",
    });
    await storePhoto(deps, ana, photoInput());

    const out = (await registry.collect({ profileId: tom, authId: "a" })) as {
      medios: {
        photos: { id: string }[];
        videos: { id: string }[];
        memories: { note: string; visibility: string }[];
      };
    };
    expect(out.medios.photos.map((p) => p.id)).toEqual([photo.id]);
    expect(out.medios.videos.map((v) => v.id)).toEqual([ready.id]);
    expect(out.medios.memories).toMatchObject([{ note: "Nota mía", visibility: "private" }]);
  });
});
