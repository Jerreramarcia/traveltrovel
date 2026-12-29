import { describe, expect, it } from "vitest";
import {
  COPYRIGHT_XYZ,
  indexOfText,
  LOCATION_KEY,
} from "../../../platform/testing/video-fixtures.js";
import { inspectVideo } from "../../../platform/video.js";
import { PENDING_VIDEO_TTL_MS, STORAGE_WARN_BYTES, type Video } from "../domain/video.js";
import {
  exifJpeg,
  OTHER_STOP_ID,
  OTHER_TRIP_ID,
  setupMedios,
  storeVideo,
  TRIP_ID,
  videoFiles,
  videoInput,
} from "../testing/use-case-setup.js";
import { createVideo, deleteVideo, getVideoFile, uploadVideoFile } from "./video-use-cases.js";

const bytesOf = async (body: ReadableStream) =>
  new Uint8Array(await new Response(body).arrayBuffer());

describe("createVideo (paso 1)", () => {
  it("deja la fila pendiente con la portada y sin vídeo", async () => {
    const { deps, tom, storage, videos } = setupMedios();
    const input = videoInput();
    const view = await createVideo(deps, tom, TRIP_ID, input, videoFiles().poster);
    expect(view).toMatchObject({
      id: input.id,
      tripId: TRIP_ID,
      ready: false,
      durationSeconds: 0,
      width: 1280,
      height: 720,
      uploadedBy: { name: "Tom" },
      mine: true,
    });
    const row = await videos.find(input.id);
    expect(row).toMatchObject({ ready: false, storageKey: null, size: 0 });
    expect(row?.posterKey).toBe(
      `trips/${TRIP_ID}/videos/${input.id}/40000000-0000-4000-8000-000000000001-poster`,
    );
    expect(storage.keys()).toEqual([row?.posterKey]);
  });

  it("una portada con APP1 Exif da 422 PHOTO_HAS_METADATA y no guarda nada", async () => {
    const { deps, tom, storage, videos } = setupMedios();
    const input = videoInput();
    await expect(createVideo(deps, tom, TRIP_ID, input, exifJpeg())).rejects.toMatchObject({
      code: "PHOTO_HAS_METADATA",
      status: 422,
    });
    expect(storage.keys()).toEqual([]);
    expect(await videos.find(input.id)).toBeNull();
  });

  it("Solo ver no sube (403) y quien no es miembro, 404, antes de leer la portada", async () => {
    const { deps, vera, zed, storage } = setupMedios();
    let read = false;
    const source = () => {
      read = true;
      return Promise.resolve(videoFiles().poster);
    };
    await expect(createVideo(deps, vera, TRIP_ID, videoInput(), source)).rejects.toMatchObject({
      status: 403,
    });
    await expect(createVideo(deps, zed, TRIP_ID, videoInput(), source)).rejects.toMatchObject({
      status: 404,
    });
    expect(read).toBe(false);
    expect(storage.keys()).toEqual([]);
  });

  it("la colocación tiene que ser del viaje (400)", async () => {
    const { deps, tom } = setupMedios();
    const { poster } = videoFiles();
    await expect(
      createVideo(deps, tom, TRIP_ID, videoInput({ stopId: OTHER_STOP_ID }), poster),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST", status: 400 });
    await expect(
      createVideo(deps, tom, TRIP_ID, videoInput({ dayNumber: 99 }), poster),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("repetir el paso 1 devuelve lo guardado; otra portada u otros datos con ese id, 409", async () => {
    const { deps, tom, ana, storage } = setupMedios();
    const input = videoInput();
    const { poster } = videoFiles();
    const first = await createVideo(deps, tom, TRIP_ID, input, poster);
    expect(await createVideo(deps, tom, TRIP_ID, input, poster)).toEqual(first);
    expect(storage.keys()).toHaveLength(1);
    await expect(
      createVideo(deps, tom, TRIP_ID, input, videoFiles({}, 9).poster),
    ).rejects.toMatchObject({ code: "ID_CONFLICT", status: 409 });
    await expect(createVideo(deps, ana, TRIP_ID, input, poster)).rejects.toMatchObject({
      code: "ID_CONFLICT",
    });
    expect(storage.keys()).toHaveLength(1);
  });

  it("borra las pendientes del viaje de más de 24 h (fila y portada) al empezar otra subida", async () => {
    const { deps, tom, ana, storage, videos, clock } = setupMedios();
    const stale = videoInput();
    const fresh = videoInput();
    await createVideo(deps, tom, TRIP_ID, stale, videoFiles().poster);
    clock.now += PENDING_VIDEO_TTL_MS - 60_000;
    await createVideo(deps, tom, TRIP_ID, fresh, videoFiles({}, 3).poster);
    clock.now += 120_000;
    await createVideo(deps, ana, TRIP_ID, videoInput(), videoFiles({}, 4).poster);
    expect(await videos.find(stale.id)).toBeNull();
    expect(await videos.find(fresh.id)).not.toBeNull();
    expect(storage.keys().filter((k) => k.includes(stale.id))).toEqual([]);
    expect(storage.keys()).toHaveLength(2);
  });

  it("una lista ya no se borra aunque sea vieja", async () => {
    const { deps, tom, videos, clock } = setupMedios();
    const { view } = await storeVideo(deps, tom);
    clock.now += 3 * PENDING_VIDEO_TTL_MS;
    await createVideo(deps, tom, TRIP_ID, videoInput(), videoFiles().poster);
    expect(await videos.find(view.id)).not.toBeNull();
  });
});

describe("uploadVideoFile (paso 2)", () => {
  async function pending(options?: Parameters<typeof videoFiles>[0]) {
    const ctx = setupMedios();
    const files = videoFiles(options);
    const input = videoInput();
    await createVideo(ctx.deps, ctx.tom, TRIP_ID, input, files.poster);
    return { ...ctx, files, input };
  }

  it("guarda el vídeo, lo deja listo y devuelve la vista", async () => {
    const { deps, tom, files, input, storage, videos } = await pending({ durationSeconds: 7.25 });
    const view = await uploadVideoFile(deps, tom, TRIP_ID, input.id, files.video);
    expect(view).toMatchObject({ id: input.id, ready: true, durationSeconds: 7.25, mine: true });
    const row = await videos.find(input.id);
    expect(row?.ready).toBe(true);
    expect(row?.storageKey).toMatch(new RegExp(`^trips/${TRIP_ID}/videos/${input.id}/`));
    expect(storage.keys()).toHaveLength(2);
    expect((await storage.get(row?.storageKey ?? ""))?.contentType).toBe("video/mp4");
  });

  it("MP4 con moov/udta/©xyz: se guarda como free, del mismo tamaño y aún legible", async () => {
    const { deps, tom, files, input, storage, videos } = await pending({ withLocation: true });
    const length = files.video.byteLength;
    const mdatAt = indexOfText(new Uint8Array(files.video), "mdat");
    await uploadVideoFile(deps, tom, TRIP_ID, input.id, files.video);
    const row = await videos.find(input.id);
    const stored = await bytesOf(
      (await storage.get(row?.storageKey ?? ""))?.body as ReadableStream,
    );
    expect(stored.length).toBe(length);
    expect(indexOfText(stored, COPYRIGHT_XYZ)).toBe(-1);
    expect(indexOfText(stored, "+40.4168")).toBe(-1);
    expect(indexOfText(stored, "udta")).toBe(-1);
    expect(indexOfText(stored, "free")).toBeGreaterThan(0);
    expect(indexOfText(stored, "mdat")).toBe(mdatAt);
    expect(inspectVideo(stored)?.durationSeconds).toBe(4);
    expect(row?.size).toBe(length);
  });

  it("MOV con moov/meta (ISO6709): se guarda como free, del mismo tamaño y como quicktime", async () => {
    const { deps, tom, files, input, storage, videos } = await pending({
      kind: "mov",
      withLocation: true,
    });
    const length = files.video.byteLength;
    await uploadVideoFile(deps, tom, TRIP_ID, input.id, files.video);
    const row = await videos.find(input.id);
    const got = await storage.get(row?.storageKey ?? "");
    const stored = await bytesOf(got?.body as ReadableStream);
    expect(got?.contentType).toBe("video/quicktime");
    expect(stored.length).toBe(length);
    expect(indexOfText(stored, LOCATION_KEY)).toBe(-1);
    expect(indexOfText(stored, "ISO6709")).toBe(-1);
    expect(indexOfText(stored, "meta")).toBe(-1);
    expect(inspectVideo(stored)?.contentType).toBe("video/quicktime");
  });

  it("30,5 s entra; 31 s da 422 VIDEO_TOO_LONG y no guarda ni deja lista la fila", async () => {
    const { deps, tom, storage, videos } = setupMedios();
    await storeVideo(deps, tom, { durationSeconds: 30.5 });
    const input = videoInput();
    const long = videoFiles({ durationSeconds: 31 });
    await createVideo(deps, tom, TRIP_ID, input, long.poster);
    await expect(uploadVideoFile(deps, tom, TRIP_ID, input.id, long.video)).rejects.toMatchObject({
      code: "VIDEO_TOO_LONG",
      status: 422,
    });
    expect((await videos.find(input.id))?.ready).toBe(false);
    expect(storage.keys().filter((k) => k.includes(input.id))).toHaveLength(1);
  });

  it("sin ftyp, un PNG o un MP4 que no se puede recorrer dan 415", async () => {
    const { deps, tom, files, input, storage } = await pending();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]).buffer;
    const truncated = files.video.slice(0, files.video.byteLength - 10);
    for (const video of [png, new ArrayBuffer(0), truncated]) {
      await expect(uploadVideoFile(deps, tom, TRIP_ID, input.id, video)).rejects.toMatchObject({
        code: "UNSUPPORTED_FILE_TYPE",
        status: 415,
      });
    }
    expect(storage.keys()).toHaveLength(1);
  });

  it("quita la ubicación en sitio: no duplica el vídeo en memoria", async () => {
    const { deps, tom, files, input } = await pending({ withLocation: true });
    await uploadVideoFile(deps, tom, TRIP_ID, input.id, files.video);
    // El mismo ArrayBuffer que se pasó quedó limpio: se tocó en sitio.
    expect(indexOfText(new Uint8Array(files.video), COPYRIGHT_XYZ)).toBe(-1);
  });

  it("solo lo sube quien creó la fila: otro miembro, 404; quien no es miembro, 404", async () => {
    const { deps, ana, zed, files, input } = await pending();
    await expect(uploadVideoFile(deps, ana, TRIP_ID, input.id, files.video)).rejects.toMatchObject({
      status: 404,
    });
    await expect(uploadVideoFile(deps, zed, TRIP_ID, input.id, files.video)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("un id que no existe o de otro viaje, 404", async () => {
    const { deps, tom, files, input } = await pending();
    await expect(
      uploadVideoFile(deps, tom, TRIP_ID, "01900000-0000-7000-8e00-00000000dead", files.video),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      uploadVideoFile(deps, tom, OTHER_TRIP_ID, input.id, files.video),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("Solo ver, 403", async () => {
    const { deps, vera, files, input } = await pending();
    await expect(uploadVideoFile(deps, vera, TRIP_ID, input.id, files.video)).rejects.toMatchObject(
      {
        status: 403,
      },
    );
  });

  it("Solo ver recibe 403 también con un id que no existe: no se entera de si existe", async () => {
    const { deps, vera, files, input } = await pending();
    const unknown = videoInput().id;
    const denied = { code: "FORBIDDEN", status: 403 };
    await expect(uploadVideoFile(deps, vera, TRIP_ID, input.id, files.video)).rejects.toMatchObject(
      denied,
    );
    await expect(uploadVideoFile(deps, vera, TRIP_ID, unknown, files.video)).rejects.toMatchObject(
      denied,
    );
  });

  it("un PUT sobre un vídeo ya listo da 409 ID_CONFLICT y no toca lo guardado", async () => {
    const { deps, tom, storage } = setupMedios();
    const { view, files } = await storeVideo(deps, tom);
    const keys = storage.keys();
    await expect(uploadVideoFile(deps, tom, TRIP_ID, view.id, files.video)).rejects.toMatchObject({
      code: "ID_CONFLICT",
      status: 409,
    });
    expect(storage.keys()).toEqual(keys);
  });

  it("dos PUT a la vez: uno gana y el otro borra lo que escribió", async () => {
    const { deps, tom, input, storage, videos } = await pending();
    const a = videoFiles({ durationSeconds: 3 }).video;
    // Simula la carrera: otra petición dejó lista la fila entre la comprobación y el markReady.
    const real = videos.markReady.bind(videos);
    let first = true;
    videos.markReady = async (id, file) => {
      if (first) {
        first = false;
        await real(id, { ...file, storageKey: "trips/otro/ganador", size: 1 });
      }
      return await real(id, file);
    };
    await expect(uploadVideoFile(deps, tom, TRIP_ID, input.id, a)).rejects.toMatchObject({
      code: "ID_CONFLICT",
    });
    expect(storage.keys().filter((k) => !k.endsWith("-poster"))).toEqual([]);
  });

  it("si falla la fila tras el put, borra el objeto", async () => {
    const { deps, tom, files, input, storage, videos } = await pending();
    videos.markReady = () => Promise.reject(new Error("base caída"));
    await expect(uploadVideoFile(deps, tom, TRIP_ID, input.id, files.video)).rejects.toThrow(
      "base caída",
    );
    expect(storage.keys()).toHaveLength(1);
  });

  it("avisa al errorReporter, una vez por subida, si el total pasa de STORAGE_WARN_BYTES", async () => {
    const { deps, tom, ana, videos, reports } = setupMedios();
    let n = 0;
    const fill = async (count: number) => {
      for (let i = 0; i < count; i += 1) {
        n += 1;
        const row: Video = {
          id: `01900000-0000-7000-8e00-${String(900 + n).padStart(12, "0")}`,
          tripId: OTHER_TRIP_ID,
          uploadedBy: null,
          memoryId: null,
          ready: true,
          dayNumber: null,
          stopId: null,
          takenAt: null,
          durationSeconds: 1,
          width: 1,
          height: 1,
          size: 2_000_000_000,
          storageKey: `k${String(n)}`,
          posterKey: `p${String(n)}`,
          createdAt: new Date(),
        };
        await videos.insert(row);
      }
    };
    await storeVideo(deps, tom);
    await fill(2); // 4 GB
    await storeVideo(deps, tom);
    expect(reports).toHaveLength(0);
    await fill(3); // 10 GB
    await storeVideo(deps, ana);
    expect(reports).toHaveLength(1);
    expect((reports[0] as Error).message).toContain(String(STORAGE_WARN_BYTES));
    await storeVideo(deps, ana);
    expect(reports).toHaveLength(2);
  });

  it("un fallo al calcular el espacio no rompe la subida", async () => {
    const { deps, tom, videos } = setupMedios();
    videos.totalBytes = () => Promise.reject(new Error("base caída"));
    await expect(storeVideo(deps, tom)).resolves.toBeDefined();
  });
});

describe("getVideoFile", () => {
  async function stored() {
    const ctx = setupMedios();
    const { view, files } = await storeVideo(ctx.deps, ctx.tom, { mdatBytes: 4000 });
    return { ...ctx, input: view, total: files.video.byteLength };
  }

  it("sin Range da el vídeo entero", async () => {
    const { deps, ana, input, total } = await stored();
    const got = await getVideoFile(deps, ana, TRIP_ID, input.id, "video");
    expect(got).toMatchObject({ kind: "file", size: total, range: null, contentType: "video/mp4" });
    if (got.kind !== "file") throw new Error("esperaba fichero");
    expect((await bytesOf(got.body)).length).toBe(total);
  });

  it("bytes=0-1023 da ese trozo con su rango y el total", async () => {
    const { deps, ana, input, total } = await stored();
    const got = await getVideoFile(deps, ana, TRIP_ID, input.id, "video", "bytes=0-1023");
    if (got.kind !== "file") throw new Error("esperaba fichero");
    expect(got.range).toEqual({ offset: 0, length: 1024 });
    expect(got.size).toBe(total);
    expect((await bytesOf(got.body)).length).toBe(1024);
  });

  it("un rango fuera del fichero no es satisfacible", async () => {
    const { deps, ana, input, total } = await stored();
    const got = await getVideoFile(
      deps,
      ana,
      TRIP_ID,
      input.id,
      "video",
      `bytes=${String(total)}-`,
    );
    expect(got).toEqual({ kind: "unsatisfiable", size: total });
  });

  it("la portada se sirve entera y el Range no cuenta", async () => {
    const { deps, ana, input } = await stored();
    const got = await getVideoFile(deps, ana, TRIP_ID, input.id, "poster", "bytes=0-9");
    if (got.kind !== "file") throw new Error("esperaba fichero");
    expect(got.contentType).toBe("image/jpeg");
    expect(got.range).toBeNull();
    expect((await bytesOf(got.body)).length).toBe(512);
  });

  it("quien no es miembro, un id de otro viaje o uno que no existe: 404", async () => {
    const { deps, zed, ana, input } = await stored();
    await expect(getVideoFile(deps, zed, TRIP_ID, input.id, "video")).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      getVideoFile(deps, ana, TRIP_ID, "01900000-0000-7000-8e00-00000000dead", "video"),
    ).rejects.toMatchObject({ status: 404 });
    await expect(getVideoFile(deps, zed, OTHER_TRIP_ID, input.id, "video")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("Solo ver también lo ve", async () => {
    const { deps, vera, input } = await stored();
    await expect(getVideoFile(deps, vera, TRIP_ID, input.id, "video")).resolves.toMatchObject({
      kind: "file",
    });
  });

  it("una pendiente da 404 en el vídeo (también a quien la subió) y no existe para los demás", async () => {
    const { deps, tom, ana } = setupMedios();
    const input = videoInput();
    await createVideo(deps, tom, TRIP_ID, input, videoFiles().poster);
    await expect(getVideoFile(deps, tom, TRIP_ID, input.id, "video")).rejects.toMatchObject({
      status: 404,
    });
    await expect(getVideoFile(deps, ana, TRIP_ID, input.id, "video")).rejects.toMatchObject({
      status: 404,
    });
    await expect(getVideoFile(deps, ana, TRIP_ID, input.id, "poster")).rejects.toMatchObject({
      status: 404,
    });
    await expect(getVideoFile(deps, tom, TRIP_ID, input.id, "poster")).resolves.toMatchObject({
      kind: "file",
    });
  });
});

describe("deleteVideo", () => {
  it("lo borra quien lo subió o el organizador: primero la fila, luego los ficheros", async () => {
    const { deps, tom, ana, sol, videos, storage } = setupMedios();
    const a = (await storeVideo(deps, tom)).input;
    const b = (await storeVideo(deps, tom)).input;
    await expect(deleteVideo(deps, sol, TRIP_ID, a.id)).rejects.toMatchObject({ status: 403 });
    await deleteVideo(deps, tom, TRIP_ID, a.id);
    expect(await videos.find(a.id)).toBeNull();
    expect(storage.keys()).toHaveLength(2);
    await deleteVideo(deps, ana, TRIP_ID, b.id);
    expect(storage.keys()).toEqual([]);
  });

  it("borra también una pendiente (su portada) a quien la creó", async () => {
    const { deps, tom, storage, videos } = setupMedios();
    const input = videoInput();
    await createVideo(deps, tom, TRIP_ID, input, videoFiles().poster);
    await deleteVideo(deps, tom, TRIP_ID, input.id);
    expect(await videos.find(input.id)).toBeNull();
    expect(storage.keys()).toEqual([]);
  });

  it("quien no es miembro, 404", async () => {
    const { deps, tom, zed } = setupMedios();
    const { input } = await storeVideo(deps, tom);
    await expect(deleteVideo(deps, zed, TRIP_ID, input.id)).rejects.toMatchObject({ status: 404 });
  });
});
