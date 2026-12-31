import { describe, expect, it } from "vitest";
import { exifJpeg, jpegOf } from "../testing/use-case-setup.js";
import {
  files,
  newPhotoId,
  photoInput,
  setupMedios,
  STOP_ID,
  storePhoto,
  storeVideo,
  TRIP_ID,
  videoFiles,
  videoInput,
} from "../testing/use-case-setup.js";
import { createVideo } from "./video-use-cases.js";
import { createMemory } from "./memory-use-cases.js";
import { createPlanMediaStore, createTripMediaSource } from "./plan-media.js";

const PLAN = "70000000-0000-4000-8000-000000000001";
const PLAN_STOP = "50000000-0000-4000-8000-0000000000aa";
const M1 = "60000000-0000-4000-8000-000000000001";

const bytesOf = async (body: ReadableStream) =>
  new Uint8Array(await new Response(body).arrayBuffer());

describe("TripMediaSource.getForPlan", () => {
  it("da fotos y vídeos listos con sus claves, y marca los privados ajenos como no visibles", async () => {
    const { deps, tom, ana, zed } = setupMedios();
    const source = createTripMediaSource(deps);
    await createMemory(deps, tom, TRIP_ID, {
      id: M1,
      note: null,
      dayNumber: 2,
      stopId: STOP_ID,
      visibility: "private",
    });
    const open = await storePhoto(deps, tom, photoInput());
    const secret = await storePhoto(deps, tom, photoInput({ memoryId: M1 }));
    const video = videoInput();
    await storeVideo(deps, tom, { durationSeconds: 5 }, video);
    const pending = videoInput();
    await createVideo(deps, tom, TRIP_ID, pending, videoFiles().poster);

    const ids = [open.id, secret.id, video.id, pending.id, newPhotoId()];
    const forAna = await source.getForPlan(ana, TRIP_ID, ids);
    expect(forAna.map((m) => m.id).sort()).toEqual([open.id, secret.id, video.id].sort());
    const byId = new Map(forAna.map((m) => [m.id, m]));
    expect(byId.get(open.id)).toMatchObject({
      kind: "photo",
      stopId: STOP_ID,
      width: 2048,
      height: 1536,
      durationSeconds: null,
      visibleToProfile: true,
    });
    expect(byId.get(open.id)?.storageKey).toMatch(new RegExp(`^trips/${TRIP_ID}/photos/`));
    expect(byId.get(open.id)?.thumbOrPosterKey).toMatch(/-thumb$/);
    expect(byId.get(secret.id)?.visibleToProfile).toBe(false);
    expect(byId.get(video.id)).toMatchObject({ kind: "video", durationSeconds: 5 });
    expect(byId.get(video.id)?.thumbOrPosterKey).toMatch(/-poster$/);
    expect(byId.get(video.id)?.size).toBeGreaterThan(0);

    const forTom = await source.getForPlan(tom, TRIP_ID, [secret.id]);
    expect(forTom[0]?.visibleToProfile).toBe(true);
    await expect(source.getForPlan(zed, TRIP_ID, [open.id])).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe("TripMediaSource.photoEvidence", () => {
  it("da fecha, día y cómo se colocó de las fotos de ese viaje, sin pedir que sea miembro", async () => {
    const { deps, tom } = setupMedios();
    const source = createTripMediaSource(deps);
    const gps = await storePhoto(deps, tom, photoInput({ placedBy: "gps" }));
    const old = await storePhoto(deps, tom, photoInput({ takenAt: null, dayNumber: null }));
    const video = videoInput();
    await storeVideo(deps, tom, { durationSeconds: 5 }, video);
    const found = await source.photoEvidence(TRIP_ID, [gps.id, old.id, video.id, newPhotoId()]);
    expect(found.sort((a, b) => a.id.localeCompare(b.id))).toEqual(
      [
        { id: gps.id, takenAt: "2027-03-11T09:15", dayNumber: 2, placedBy: "gps" },
        { id: old.id, takenAt: null, dayNumber: null, placedBy: null },
      ].sort((a, b) => a.id.localeCompare(b.id)),
    );
    expect(await source.photoEvidence("00000000-0000-4000-8000-0000000000ff", [gps.id])).toEqual(
      [],
    );
    expect(await source.photoEvidence(TRIP_ID, [])).toEqual([]);
  });
});

describe("PlanMediaStore.copyFromTrip", () => {
  const setup = async () => {
    const ctx = setupMedios();
    const store = createPlanMediaStore(ctx.deps);
    const photo = await storePhoto(ctx.deps, ctx.tom, photoInput());
    const video = videoInput();
    await storeVideo(ctx.deps, ctx.tom, { durationSeconds: 6 }, video);
    return { ...ctx, store, photo, video };
  };
  const planKeys = (storage: { keys(): string[] }) =>
    storage.keys().filter((k) => k.startsWith("plans/"));

  it("copia en R2 a plans/<plan>/<versión>/... y crea filas plan_media", async () => {
    const { store, tom, storage, planMedia, photo, video, deps } = await setup();
    const result = await store.copyFromTrip(tom, {
      planId: PLAN,
      version: 1,
      tripId: TRIP_ID,
      items: [
        { mediaId: photo.id, stopId: PLAN_STOP, position: 0 },
        { mediaId: video.id, stopId: PLAN_STOP, position: 1, people: "permission" },
      ],
    });
    expect(result.missing).toEqual([]);
    expect(result.media).toHaveLength(2);
    const [p, v] = result.media;
    expect(p).toMatchObject({
      planId: PLAN,
      version: 1,
      stopId: PLAN_STOP,
      kind: "photo",
      position: 0,
      sourceMediaId: photo.id,
      blurredFrom: null,
      people: "none",
      width: 2048,
      durationSeconds: null,
    });
    expect(p?.storageKey).toBe(`plans/${PLAN}/1/${p?.id ?? ""}`);
    expect(p?.thumbOrPosterKey).toBe(`plans/${PLAN}/1/${p?.id ?? ""}-thumb`);
    expect(v).toMatchObject({ kind: "video", people: "permission", durationSeconds: 6 });
    expect(v?.thumbOrPosterKey).toBe(`plans/${PLAN}/1/${v?.id ?? ""}-poster`);
    expect(planKeys(storage)).toEqual(
      [p?.storageKey, p?.thumbOrPosterKey, v?.storageKey, v?.thumbOrPosterKey].sort(),
    );
    expect((await planMedia.listForPlan(PLAN, 1)).map((m) => m.id)).toEqual([p?.id, v?.id]);
    // Los bytes copiados son los del viaje.
    const source = await deps.repo.find(photo.id);
    const original = await storage.get(source?.storageKey as string);
    const copy = await storage.get(p?.storageKey as string);
    expect(await bytesOf(copy?.body as ReadableStream)).toEqual(
      await bytesOf(original?.body as ReadableStream),
    );
  });

  it("si falta un medio no copia nada y devuelve los que faltan (borrado, pendiente o privado ajeno)", async () => {
    const { store, tom, ana, storage, planMedia, photo, deps } = await setup();
    const gone = newPhotoId();
    const pending = videoInput();
    await createVideo(deps, tom, TRIP_ID, pending, videoFiles().poster);
    await createMemory(deps, tom, TRIP_ID, {
      id: M1,
      note: null,
      dayNumber: 2,
      stopId: null,
      visibility: "private",
    });
    const secret = await storePhoto(deps, tom, photoInput({ memoryId: M1 }));
    const before = storage.keys();

    const result = await store.copyFromTrip(ana, {
      planId: PLAN,
      version: 1,
      tripId: TRIP_ID,
      items: [photo.id, gone, pending.id, secret.id].map((mediaId, position) => ({
        mediaId,
        stopId: PLAN_STOP,
        position,
      })),
    });
    expect(result.media).toEqual([]);
    expect(result.missing.sort()).toEqual([gone, pending.id, secret.id].sort());
    expect(storage.keys()).toEqual(before);
    expect(await planMedia.listForPlan(PLAN, 1)).toEqual([]);
  });

  it("si el fichero de un medio ya no está en R2, lo da como missing y limpia lo copiado", async () => {
    const { store, tom, storage, planMedia, photo, video, deps } = await setup();
    const row = await deps.videos.find(video.id);
    await storage.delete(row?.storageKey as string);
    const result = await store.copyFromTrip(tom, {
      planId: PLAN,
      version: 1,
      tripId: TRIP_ID,
      items: [
        { mediaId: photo.id, stopId: null, position: 0 },
        { mediaId: video.id, stopId: null, position: 1 },
      ],
    });
    expect(result).toEqual({ media: [], missing: [video.id] });
    expect(planKeys(storage)).toEqual([]);
    expect(await planMedia.listForPlan(PLAN, 1)).toEqual([]);
  });

  it("si falla el guardado de filas no deja nada copiado en R2", async () => {
    const { store, tom, storage, planMedia, photo, video } = await setup();
    planMedia.insertMany = () => Promise.reject(new Error("base caída"));
    await expect(
      store.copyFromTrip(tom, {
        planId: PLAN,
        version: 1,
        tripId: TRIP_ID,
        items: [
          { mediaId: photo.id, stopId: null, position: 0 },
          { mediaId: video.id, stopId: null, position: 1 },
        ],
      }),
    ).rejects.toThrow("base caída");
    expect(planKeys(storage)).toEqual([]);
  });

  it("quien no es miembro del viaje, 404", async () => {
    const { store, zed, photo } = await setup();
    await expect(
      store.copyFromTrip(zed, {
        planId: PLAN,
        version: 1,
        tripId: TRIP_ID,
        items: [{ mediaId: photo.id, stopId: null, position: 0 }],
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("PlanMediaStore: fotos difuminadas, lectura, servir y borrar", () => {
  it("putBlurredPhoto guarda foto y miniatura sin metadatos y respeta los topes", async () => {
    const { deps, storage, planMedia } = setupMedios();
    const store = createPlanMediaStore(deps);
    const item = await store.putBlurredPhoto({
      planId: PLAN,
      version: 2,
      stopId: PLAN_STOP,
      position: 3,
      width: 1000,
      height: 800,
      sourceMediaId: null,
      blurredFrom: null,
      files: files(),
    });
    expect(item).toMatchObject({
      kind: "photo",
      version: 2,
      position: 3,
      people: "blurred",
      sourceMediaId: null,
      blurredFrom: null,
      size: 4096,
    });
    expect(item.storageKey).toBe(`plans/${PLAN}/2/${item.id}`);
    expect(storage.keys()).toEqual([item.storageKey, item.thumbOrPosterKey].sort());
    expect((await planMedia.find(item.id))?.id).toBe(item.id);

    const base = { planId: PLAN, version: 2, stopId: null, position: 0, width: 1, height: 1 };
    await expect(
      store.putBlurredPhoto({ ...base, files: { image: exifJpeg(), thumb: jpegOf(512) } }),
    ).rejects.toMatchObject({ code: "PHOTO_HAS_METADATA", status: 422 });
    await expect(
      store.putBlurredPhoto({ ...base, files: { image: jpegOf(512), thumb: exifJpeg() } }),
    ).rejects.toMatchObject({ code: "PHOTO_HAS_METADATA" });
    await expect(
      store.putBlurredPhoto({
        ...base,
        files: { image: jpegOf(1_048_577), thumb: jpegOf(512) },
      }),
    ).rejects.toMatchObject({ code: "FILE_TOO_LARGE", status: 413 });
    await expect(
      store.putBlurredPhoto({
        ...base,
        files: { image: jpegOf(512), thumb: jpegOf(102_401) },
      }),
    ).rejects.toMatchObject({ code: "FILE_TOO_LARGE", status: 413 });
    expect(storage.keys().length).toBe(2);
  });

  it("putBlurredPhoto con el id del cliente: repetir lo mismo devuelve lo guardado; otra cosa, 409", async () => {
    const { deps, storage, planMedia } = setupMedios();
    const store = createPlanMediaStore(deps);
    const id = "01900000-0000-7000-8d00-000000000001";
    const input = {
      id,
      planId: PLAN,
      version: 2,
      stopId: PLAN_STOP,
      position: 0,
      width: 1000,
      height: 800,
      blurredFrom: null,
      files: files(),
    };
    const first = await store.putBlurredPhoto(input);
    expect(first.id).toBe(id);
    expect(first.storageKey).toBe(`plans/${PLAN}/2/${id}`);
    const keys = storage.keys();

    // El reintento (la respuesta se perdió): lo guardado, sin escribir ni crear nada.
    const again = await store.putBlurredPhoto({ ...input, files: files() });
    expect(again).toEqual(first);
    expect(storage.keys()).toEqual(keys);
    expect(await planMedia.listForPlan(PLAN, 2)).toHaveLength(1);

    // El mismo id con otra cosa: 409, y lo guardado sigue intacto.
    for (const other of [
      { ...input, files: files(7) },
      { ...input, width: 999 },
      { ...input, stopId: null },
      { ...input, version: 3 },
    ]) {
      await expect(store.putBlurredPhoto(other)).rejects.toMatchObject({
        code: "ID_CONFLICT",
        status: 409,
      });
    }
    expect(await planMedia.find(id)).toMatchObject({ width: 1000, version: 2 });
    const stored = await storage.get(first.storageKey);
    const bytes = new Uint8Array(await new Response(stored?.body).arrayBuffer());
    expect(bytes).toEqual(new Uint8Array(files().image));
  });

  it("listForPlan, serve (con rango para vídeo) y borrado por versión y por plan", async () => {
    const { deps, tom, storage } = setupMedios();
    const store = createPlanMediaStore(deps);
    const photo = await storePhoto(deps, tom, photoInput());
    const video = videoInput();
    await storeVideo(deps, tom, {}, video);
    const v1 = await store.copyFromTrip(tom, {
      planId: PLAN,
      version: 1,
      tripId: TRIP_ID,
      items: [
        { mediaId: video.id, stopId: PLAN_STOP, position: 1 },
        { mediaId: photo.id, stopId: PLAN_STOP, position: 0 },
      ],
    });
    await store.copyFromTrip(tom, {
      planId: PLAN,
      version: 2,
      tripId: TRIP_ID,
      items: [{ mediaId: photo.id, stopId: PLAN_STOP, position: 0 }],
    });
    const listed = await store.listForPlan(PLAN, 1);
    expect(listed.map((m) => m.kind)).toEqual(["photo", "video"]);
    expect(await store.listForPlan(PLAN, 3)).toEqual([]);

    const [p, v] = listed;
    const main = await store.serve(PLAN, 1, p?.id as string, "main");
    expect(main).toMatchObject({ kind: "file", contentType: "image/jpeg", range: null });
    const thumb = await store.serve(PLAN, 1, p?.id as string, "preview");
    expect(thumb?.kind === "file" && thumb.size).toBe(512);
    const whole = await store.serve(PLAN, 1, v?.id as string, "main");
    expect(whole).toMatchObject({ kind: "file", contentType: "video/mp4" });
    const size = whole?.kind === "file" ? whole.size : 0;
    const part = await store.serve(PLAN, 1, v?.id as string, "main", "bytes=0-9");
    expect(part).toMatchObject({ kind: "file", range: { offset: 0, length: 10 }, size });
    if (part?.kind === "file") expect((await bytesOf(part.body)).length).toBe(10);
    expect(await store.serve(PLAN, 1, v?.id as string, "main", `bytes=${String(size)}-`)).toEqual({
      kind: "unsatisfiable",
      size,
    });
    // Un id de otra versión o de otro plan no se sirve.
    expect(await store.serve(PLAN, 2, p?.id as string, "main")).toBeNull();
    expect(
      await store.serve("70000000-0000-4000-8000-0000000000ff", 1, p?.id as string, "main"),
    ).toBeNull();
    expect(await store.serve(PLAN, 1, newPhotoId(), "main")).toBeNull();

    await store.deleteVersion(PLAN, 1);
    expect(await store.listForPlan(PLAN, 1)).toEqual([]);
    expect(await store.listForPlan(PLAN, 2)).toHaveLength(1);
    expect(storage.keys().filter((k) => k.startsWith(`plans/${PLAN}/1/`))).toEqual([]);
    expect(storage.keys().filter((k) => k.startsWith(`plans/${PLAN}/2/`))).toHaveLength(2);
    // La copia no toca los ficheros del viaje.
    expect(storage.keys().filter((k) => k.startsWith("trips/"))).toHaveLength(4);

    await store.deletePlan(PLAN);
    expect(await store.listForPlan(PLAN, 2)).toEqual([]);
    expect(storage.keys().filter((k) => k.startsWith("plans/"))).toEqual([]);
    expect(v1.media).toHaveLength(2);
  });

  it("arrange deja solo lo que se queda (filas y ficheros) y recoloca los que quedan", async () => {
    const { deps, tom, storage } = setupMedios();
    const store = createPlanMediaStore(deps);
    const a = await storePhoto(deps, tom, photoInput());
    const b = await storePhoto(deps, tom, photoInput());
    const copied = await store.copyFromTrip(tom, {
      planId: PLAN,
      version: 1,
      tripId: TRIP_ID,
      items: [
        { mediaId: a.id, stopId: PLAN_STOP, position: 0 },
        { mediaId: b.id, stopId: PLAN_STOP, position: 1 },
      ],
    });
    const blurred = await store.putBlurredPhoto({
      planId: PLAN,
      version: 1,
      stopId: PLAN_STOP,
      position: 9,
      width: 100,
      height: 80,
      files: { image: jpegOf(2048), thumb: jpegOf(256) },
    });
    const other = await store.putBlurredPhoto({
      planId: PLAN,
      version: 2,
      stopId: PLAN_STOP,
      position: 0,
      width: 100,
      height: 80,
      files: { image: jpegOf(2048), thumb: jpegOf(256) },
    });
    const keptCopy = copied.media[1]?.id as string;
    const droppedCopy = copied.media[0]?.id as string;

    const kept = await store.arrange(PLAN, 1, [
      { mediaId: blurred.id, stopId: PLAN_STOP, position: 0, people: "blurred" },
      { mediaId: keptCopy, stopId: null, position: 1, people: "permission" },
      // Un id que no es de esa versión se ignora.
      { mediaId: other.id, stopId: null, position: 5, people: "none" },
    ]);
    expect(kept.map((m) => m.id)).toEqual([blurred.id, keptCopy]);
    const listed = await store.listForPlan(PLAN, 1);
    expect(listed.map((m) => [m.id, m.stopId, m.position, m.people])).toEqual([
      [blurred.id, PLAN_STOP, 0, "blurred"],
      [keptCopy, null, 1, "permission"],
    ]);
    expect(await store.listForPlan(PLAN, 2)).toHaveLength(1);
    const keys = storage.keys().filter((k) => k.startsWith(`plans/${PLAN}/`));
    expect(keys.some((k) => k.includes(droppedCopy))).toBe(false);
    expect(keys.filter((k) => k.includes(keptCopy))).toHaveLength(2);
    expect(keys.filter((k) => k.startsWith(`plans/${PLAN}/2/`))).toHaveLength(2);
    // Los ficheros del viaje no se tocan.
    expect(storage.keys().filter((k) => k.startsWith("trips/"))).toHaveLength(4);
  });

  it("listBySources da los medios de planes que salen de esas fotos del viaje", async () => {
    const { deps, tom } = setupMedios();
    const store = createPlanMediaStore(deps);
    const a = await storePhoto(deps, tom, photoInput());
    const copied = await store.copyFromTrip(tom, {
      planId: PLAN,
      version: 1,
      tripId: TRIP_ID,
      items: [{ mediaId: a.id, stopId: PLAN_STOP, position: 0 }],
    });
    expect(await store.listBySources([a.id])).toEqual([
      expect.objectContaining({
        id: copied.media[0]?.id,
        planId: PLAN,
        version: 1,
        sourceMediaId: a.id,
      }),
    ]);
  });

  it("removeMany borra solo esos medios de esa versión, filas y ficheros", async () => {
    const { deps, tom, storage } = setupMedios();
    const store = createPlanMediaStore(deps);
    const a = await storePhoto(deps, tom, photoInput());
    const b = await storePhoto(deps, tom, photoInput());
    const copied = await store.copyFromTrip(tom, {
      planId: PLAN,
      version: 1,
      tripId: TRIP_ID,
      items: [
        { mediaId: a.id, stopId: PLAN_STOP, position: 0 },
        { mediaId: b.id, stopId: PLAN_STOP, position: 1 },
      ],
    });
    const [first, second] = copied.media;
    await store.removeMany(PLAN, 1, [first?.id as string, M1]);
    expect((await store.listForPlan(PLAN, 1)).map((m) => m.id)).toEqual([second?.id]);
    expect(storage.keys().filter((k) => k.startsWith(`plans/${PLAN}/1/`))).toHaveLength(2);
  });
});

describe("PlanMediaStore.copyFromPlan", () => {
  const PLAN_STOP_2 = "50000000-0000-4000-8000-0000000000bb";
  /** Una versión 1 con una copia de una foto del viaje, un vídeo y una difuminada. */
  const setup = async () => {
    const ctx = setupMedios();
    const store = createPlanMediaStore(ctx.deps);
    const photo = await storePhoto(ctx.deps, ctx.tom, photoInput());
    const video = videoInput();
    await storeVideo(ctx.deps, ctx.tom, { durationSeconds: 6 }, video);
    const copied = await store.copyFromTrip(ctx.tom, {
      planId: PLAN,
      version: 1,
      tripId: TRIP_ID,
      items: [
        { mediaId: photo.id, stopId: PLAN_STOP, position: 0, people: "permission" },
        { mediaId: video.id, stopId: PLAN_STOP, position: 1 },
      ],
    });
    const blurred = await store.putBlurredPhoto({
      planId: PLAN,
      version: 1,
      stopId: PLAN_STOP,
      position: 2,
      width: 8,
      height: 6,
      blurredFrom: photo.id,
      files: files(3),
    });
    const v1 = [...copied.media, blurred];
    return { ...ctx, store, photo, video, v1 };
  };

  it("copia en R2 de la versión publicada a la siguiente, con filas que recuerdan su origen", async () => {
    const { store, storage, v1, photo } = await setup();
    const result = await store.copyFromPlan({
      planId: PLAN,
      fromVersion: 1,
      toVersion: 2,
      items: v1.map((m, position) => ({
        mediaId: m.id,
        stopId: PLAN_STOP_2,
        position,
        people: m.people,
      })),
    });
    expect(result.map((r) => r.fromId)).toEqual(v1.map((m) => m.id));
    const v2 = await store.listForPlan(PLAN, 2);
    expect(v2.map((m) => [m.kind, m.stopId, m.people, m.sourceMediaId, m.blurredFrom])).toEqual([
      ["photo", PLAN_STOP_2, "permission", photo.id, null],
      ["video", PLAN_STOP_2, "none", v1[1]?.sourceMediaId, null],
      ["photo", PLAN_STOP_2, "blurred", null, photo.id],
    ]);
    for (const m of v2) {
      expect(m.storageKey).toBe(`plans/${PLAN}/2/${m.id}`);
      expect(await storage.get(m.storageKey)).not.toBeNull();
      expect(await storage.get(m.thumbOrPosterKey)).not.toBeNull();
    }
    // Los bytes son los de la versión 1, que sigue igual.
    const from = await storage.get(v1[2]?.storageKey as string);
    const to = await storage.get(v2[2]?.storageKey as string);
    expect(await bytesOf(to?.body as ReadableStream)).toEqual(
      await bytesOf(from?.body as ReadableStream),
    );
    expect(await store.listForPlan(PLAN, 1)).toHaveLength(3);
  });

  it("si R2 falla a medias, borra lo copiado y no deja filas", async () => {
    const { store, storage, v1, planMedia } = await setup();
    const realCopy = storage.copy.bind(storage);
    let copies = 0;
    storage.copy = (from, to) => {
      copies += 1;
      return copies === 3 ? Promise.reject(new Error("R2 caído")) : realCopy(from, to);
    };
    await expect(
      store.copyFromPlan({
        planId: PLAN,
        fromVersion: 1,
        toVersion: 2,
        items: v1.map((m, position) => ({
          mediaId: m.id,
          stopId: null,
          position,
          people: m.people,
        })),
      }),
    ).rejects.toThrow("R2 caído");
    expect(storage.keys().filter((k) => k.startsWith(`plans/${PLAN}/2/`))).toEqual([]);
    expect(await planMedia.listForPlan(PLAN, 2)).toEqual([]);
  });

  it("si falla el guardado de filas no deja nada copiado en R2; un medio que no es de la versión, error", async () => {
    const { store, storage, v1, planMedia } = await setup();
    const realInsert = planMedia.insertMany.bind(planMedia);
    planMedia.insertMany = () => Promise.reject(new Error("base caída"));
    const items = v1.map((m, position) => ({
      mediaId: m.id,
      stopId: null,
      position,
      people: m.people,
    }));
    await expect(
      store.copyFromPlan({ planId: PLAN, fromVersion: 1, toVersion: 2, items }),
    ).rejects.toThrow("base caída");
    expect(storage.keys().filter((k) => k.startsWith(`plans/${PLAN}/2/`))).toEqual([]);
    planMedia.insertMany = realInsert;
    await expect(
      store.copyFromPlan({
        planId: PLAN,
        fromVersion: 1,
        toVersion: 2,
        items: [{ mediaId: newPhotoId(), stopId: null, position: 0, people: "none" }],
      }),
    ).rejects.toThrow();
    expect(storage.keys().filter((k) => k.startsWith(`plans/${PLAN}/2/`))).toEqual([]);
  });
});
