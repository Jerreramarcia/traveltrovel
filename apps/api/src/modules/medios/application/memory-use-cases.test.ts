import { describe, expect, it } from "vitest";
import { STORAGE_WARN_BYTES } from "../domain/video.js";
import {
  files,
  newPhotoId,
  OTHER_STOP_ID,
  OTHER_TRIP_ID,
  photoInput,
  setupMedios,
  STOP_ID,
  storePhoto,
  storeVideo,
  TRIP_ID,
  videoFiles,
  videoInput,
} from "../testing/use-case-setup.js";
import { getPhotoFile, listPhotos, updatePhoto, uploadPhoto } from "./photo-use-cases.js";
import { createMemory, deleteMemory, updateMemory, type MemoryInput } from "./memory-use-cases.js";
import { createVideo, deleteVideo, getVideoFile } from "./video-use-cases.js";

const MEMORY_A = "60000000-0000-4000-8000-00000000000a";
const MEMORY_B = "60000000-0000-4000-8000-00000000000b";
const MEMORY_C = "60000000-0000-4000-8000-00000000000c";

const memoryInput = (overrides: Partial<MemoryInput> = {}): MemoryInput => ({
  id: MEMORY_A,
  note: "Atardecer en el templo",
  dayNumber: 2,
  stopId: STOP_ID,
  visibility: "group",
  ...overrides,
});

describe("createMemory", () => {
  it("crea el recuerdo con su autor y es idempotente con el mismo id y los mismos datos", async () => {
    const { deps, tom } = setupMedios();
    const view = await createMemory(deps, tom, TRIP_ID, memoryInput());
    expect(view).toMatchObject({
      id: MEMORY_A,
      tripId: TRIP_ID,
      note: "Atardecer en el templo",
      dayNumber: 2,
      stopId: STOP_ID,
      visibility: "group",
      author: { name: "Tom" },
      mine: true,
    });
    expect(await createMemory(deps, tom, TRIP_ID, memoryInput())).toMatchObject({ id: MEMORY_A });
    expect((await deps.memories.listByTrip(TRIP_ID)).length).toBe(1);
  });

  it("el mismo id con otros datos u otro autor da 409 ID_CONFLICT", async () => {
    const { deps, tom, ana } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput());
    await expect(
      createMemory(deps, tom, TRIP_ID, memoryInput({ note: "Otra" })),
    ).rejects.toMatchObject({ code: "ID_CONFLICT", status: 409 });
    await expect(createMemory(deps, ana, TRIP_ID, memoryInput())).rejects.toMatchObject({
      code: "ID_CONFLICT",
    });
  });

  it("Solo ver no crea (403), quien no es miembro 404, y el día y la parada son del viaje (400)", async () => {
    const { deps, vera, zed, tom } = setupMedios();
    await expect(createMemory(deps, vera, TRIP_ID, memoryInput())).rejects.toMatchObject({
      status: 403,
    });
    await expect(createMemory(deps, zed, TRIP_ID, memoryInput())).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      createMemory(deps, tom, TRIP_ID, memoryInput({ dayNumber: 9 })),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      createMemory(deps, tom, TRIP_ID, memoryInput({ stopId: OTHER_STOP_ID })),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("una nota en blanco se guarda como sin nota", async () => {
    const { deps, tom } = setupMedios();
    expect((await createMemory(deps, tom, TRIP_ID, memoryInput({ note: "   " }))).note).toBeNull();
  });
});

describe("recuerdos y sus medios", () => {
  it("subir fotos con memoryId: debe ser un recuerdo del mismo viaje y de quien sube (si no, 404)", async () => {
    const { deps, tom, ana, zed, memories } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput());
    const ok = await storePhoto(deps, tom, photoInput({ memoryId: MEMORY_A }));
    expect(ok.id).toBeTruthy();
    expect((await deps.repo.find(ok.id))?.memoryId).toBe(MEMORY_A);
    // De otra persona del viaje (aunque sea el recuerdo del grupo).
    await expect(storePhoto(deps, ana, photoInput({ memoryId: MEMORY_A }))).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    // Inexistente.
    await expect(storePhoto(deps, tom, photoInput({ memoryId: MEMORY_B }))).rejects.toMatchObject({
      status: 404,
    });
    // De otro viaje.
    await createMemory(deps, zed, OTHER_TRIP_ID, memoryInput({ id: MEMORY_B, stopId: null }));
    await expect(storePhoto(deps, tom, photoInput({ memoryId: MEMORY_B }))).rejects.toMatchObject({
      status: 404,
    });
    expect((await memories.listByTrip(TRIP_ID)).length).toBe(1);
  });

  it("un vídeo acepta memoryId con las mismas reglas y lo guarda", async () => {
    const { deps, tom, ana, videos } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput());
    const input = videoInput({ memoryId: MEMORY_A });
    const { view } = await storeVideo(deps, tom, {}, input);
    expect(view.memoryId).toBe(MEMORY_A);
    expect((await videos.find(input.id))?.memoryId).toBe(MEMORY_A);
    await expect(
      createVideo(deps, ana, TRIP_ID, videoInput({ memoryId: MEMORY_A }), videoFiles().poster),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      createVideo(deps, tom, TRIP_ID, videoInput({ memoryId: MEMORY_B }), videoFiles().poster),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("repetir la subida de una foto con otro memoryId es un conflicto", async () => {
    const { deps, tom } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput());
    const input = photoInput({ memoryId: MEMORY_A });
    await storePhoto(deps, tom, input);
    await storePhoto(deps, tom, input);
    await expect(storePhoto(deps, tom, { ...input, memoryId: null })).rejects.toMatchObject({
      code: "ID_CONFLICT",
    });
  });

  it("un recuerdo lleva fotos o un solo vídeo: lo contrario da 409 ID_CONFLICT", async () => {
    const { deps, tom } = setupMedios();
    const M_PHOTOS = "60000000-0000-4000-8000-0000000000b1";
    const M_VIDEO = "60000000-0000-4000-8000-0000000000b2";
    await createMemory(deps, tom, TRIP_ID, memoryInput({ id: M_PHOTOS }));
    await createMemory(deps, tom, TRIP_ID, memoryInput({ id: M_VIDEO }));
    await storePhoto(deps, tom, photoInput({ memoryId: M_PHOTOS }));
    await storePhoto(deps, tom, photoInput({ memoryId: M_PHOTOS }));
    const conflict = { code: "ID_CONFLICT", status: 409 };
    // Vídeo a un recuerdo con fotos.
    await expect(
      createVideo(deps, tom, TRIP_ID, videoInput({ memoryId: M_PHOTOS }), videoFiles().poster),
    ).rejects.toMatchObject(conflict);
    // Un vídeo (aunque esté pendiente) cierra el recuerdo: ni otro vídeo ni fotos.
    const first = videoInput({ memoryId: M_VIDEO });
    await createVideo(deps, tom, TRIP_ID, first, videoFiles().poster);
    await expect(
      createVideo(deps, tom, TRIP_ID, videoInput({ memoryId: M_VIDEO }), videoFiles({}, 2).poster),
    ).rejects.toMatchObject(conflict);
    await expect(storePhoto(deps, tom, photoInput({ memoryId: M_VIDEO }))).rejects.toMatchObject(
      conflict,
    );
    // Repetir el mismo paso 1 sigue siendo un reintento, no un conflicto.
    await expect(
      createVideo(deps, tom, TRIP_ID, first, videoFiles().poster),
    ).resolves.toMatchObject({ id: first.id });
  });

  it("recuerdo private: sus fotos y vídeos no salen en la lista ni se sirven a otra persona (404)", async () => {
    const { deps, tom, ana } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput({ visibility: "private" }));
    await createMemory(deps, tom, TRIP_ID, memoryInput({ id: MEMORY_B, visibility: "private" }));
    const photo = await storePhoto(deps, tom, photoInput({ memoryId: MEMORY_A }));
    const video = await storeVideo(deps, tom, {}, videoInput({ memoryId: MEMORY_B }));
    const open = await storePhoto(deps, tom, photoInput());

    const mine = await listPhotos(deps, tom, TRIP_ID, { limit: 100 });
    expect(mine.photos.map((p) => p.id).sort()).toEqual([photo.id, open.id].sort());
    const theirs = await listPhotos(deps, ana, TRIP_ID, { limit: 100 });
    expect(theirs.photos.map((p) => p.id)).toEqual([open.id]);

    for (const variant of ["image", "thumb"] as const) {
      await expect(getPhotoFile(deps, ana, TRIP_ID, photo.id, variant)).rejects.toMatchObject({
        status: 404,
      });
      expect((await getPhotoFile(deps, tom, TRIP_ID, photo.id, variant)).id).toBe(photo.id);
    }
    for (const variant of ["video", "poster"] as const) {
      await expect(getVideoFile(deps, ana, TRIP_ID, video.input.id, variant)).rejects.toMatchObject(
        { status: 404 },
      );
      expect((await getVideoFile(deps, tom, TRIP_ID, video.input.id, variant)).kind).toBe("file");
    }
    // Ni recolocar ni borrar a ciegas: ni siquiera el organizador sabe que existen.
    await expect(
      updatePhoto(deps, ana, TRIP_ID, photo.id, { dayNumber: 1, stopId: null }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(deleteVideo(deps, ana, TRIP_ID, video.input.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("el autor pasa el recuerdo a private y deja de salir para el resto; al volver a group, vuelve", async () => {
    const { deps, tom, ana } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput());
    const photo = await storePhoto(deps, tom, photoInput({ memoryId: MEMORY_A }));
    expect((await listPhotos(deps, ana, TRIP_ID, { limit: 10 })).photos.map((p) => p.id)).toEqual([
      photo.id,
    ]);
    const changed = await updateMemory(deps, tom, TRIP_ID, MEMORY_A, { visibility: "private" });
    expect(changed.visibility).toBe("private");
    expect((await listPhotos(deps, ana, TRIP_ID, { limit: 10 })).photos).toEqual([]);
    await updateMemory(deps, tom, TRIP_ID, MEMORY_A, { visibility: "group" });
    expect((await listPhotos(deps, ana, TRIP_ID, { limit: 10 })).photos.length).toBe(1);
  });
});

describe("updateMemory y deleteMemory", () => {
  it("solo el autor cambia: otra persona ve 403 (grupo) o 404 (private)", async () => {
    const { deps, tom, ana } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput());
    await expect(
      updateMemory(deps, ana, TRIP_ID, MEMORY_A, { note: "mío ahora" }),
    ).rejects.toMatchObject({ status: 403 });
    await updateMemory(deps, tom, TRIP_ID, MEMORY_A, { visibility: "private" });
    await expect(
      updateMemory(deps, ana, TRIP_ID, MEMORY_A, { note: "mío ahora" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(deleteMemory(deps, ana, TRIP_ID, MEMORY_A)).rejects.toMatchObject({ status: 404 });
  });

  it("cambia nota, día y parada (validados contra el viaje); una nota en blanco la quita", async () => {
    const { deps, tom } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput());
    const view = await updateMemory(deps, tom, TRIP_ID, MEMORY_A, {
      note: "  Nueva  ",
      dayNumber: 3,
      stopId: null,
    });
    expect(view).toMatchObject({ note: "Nueva", dayNumber: 3, stopId: null });
    expect((await updateMemory(deps, tom, TRIP_ID, MEMORY_A, { note: " " })).note).toBeNull();
    await expect(
      updateMemory(deps, tom, TRIP_ID, MEMORY_A, { dayNumber: 99 }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(updateMemory(deps, tom, TRIP_ID, MEMORY_B, { note: "x" })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("borrar un recuerdo borra sus fotos y vídeos (filas y R2); el organizador puede borrar los del grupo", async () => {
    const { deps, tom, ana, storage } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput());
    const a = await storePhoto(deps, tom, photoInput({ memoryId: MEMORY_A }));
    const b = await storePhoto(deps, tom, photoInput({ memoryId: MEMORY_A }));
    await createMemory(deps, tom, TRIP_ID, memoryInput({ id: MEMORY_B }));
    await createMemory(deps, tom, TRIP_ID, memoryInput({ id: MEMORY_C }));
    const video = await storeVideo(deps, tom, {}, videoInput({ memoryId: MEMORY_B }));
    // Un vídeo pendiente de otro recuerdo también se va.
    const pending = videoInput({ memoryId: MEMORY_C });
    await createVideo(deps, tom, TRIP_ID, pending, videoFiles().poster);
    const keep = await storePhoto(deps, tom, photoInput());
    expect(storage.keys().length).toBe(9);

    for (const id of [MEMORY_A, MEMORY_B, MEMORY_C]) await deleteMemory(deps, ana, TRIP_ID, id);

    expect(await deps.memories.find(MEMORY_A)).toBeNull();
    for (const id of [a.id, b.id]) expect(await deps.repo.find(id)).toBeNull();
    for (const id of [video.input.id, pending.id]) expect(await deps.videos.find(id)).toBeNull();
    expect(await deps.repo.find(keep.id)).not.toBeNull();
    // Solo quedan los dos ficheros de la foto suelta.
    expect(storage.keys().length).toBe(2);
    await expect(deleteMemory(deps, ana, TRIP_ID, MEMORY_A)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("un viajero no borra el recuerdo de otro (403)", async () => {
    const { deps, tom, sol } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memoryInput());
    await expect(deleteMemory(deps, sol, TRIP_ID, MEMORY_A)).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe("subida de fotos y aviso de espacio", () => {
  it("una foto subida avisa (registros y Sentry) si lo guardado pasa de STORAGE_WARN_BYTES", async () => {
    const { deps, tom, reports, repo } = setupMedios();
    await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    expect(reports).toEqual([]);
    await repo.insert({
      id: newPhotoId(),
      tripId: TRIP_ID,
      uploadedBy: tom,
      dayNumber: null,
      stopId: null,
      memoryId: null,
      takenAt: null,
      storageKey: "trips/x/photos/y/a",
      thumbKey: "trips/x/photos/y/a-thumb",
      width: 1,
      height: 1,
      size: STORAGE_WARN_BYTES,
      createdAt: new Date(),
    });
    await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    expect(reports.length).toBe(1);
  });
});
