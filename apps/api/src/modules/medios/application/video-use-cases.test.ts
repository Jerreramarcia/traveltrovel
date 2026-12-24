import { describe, expect, it } from "vitest";
import { inspectVideo } from "../../../platform/video.js";
import {
  COPYRIGHT_XYZ,
  indexOfText,
  LOCATION_KEY,
} from "../../../platform/testing/video-fixtures.js";
import { STORAGE_WARN_BYTES } from "../domain/video.js";
import {
  exifJpeg,
  OTHER_STOP_ID,
  OTHER_TRIP_ID,
  setupMedios,
  TRIP_ID,
  videoFiles,
  videoInput,
} from "../testing/use-case-setup.js";
import { deleteVideo, getVideoFile, uploadVideo } from "./video-use-cases.js";

const bytesOf = async (body: ReadableStream) =>
  new Uint8Array(await new Response(body).arrayBuffer());

describe("uploadVideo", () => {
  it("guarda el vídeo y la portada con claves del intento y devuelve la vista", async () => {
    const { deps, tom, storage, videos } = setupMedios();
    const input = videoInput();
    const view = await uploadVideo(deps, tom, TRIP_ID, input, videoFiles({ durationSeconds: 4 }));
    expect(view).toMatchObject({
      id: input.id,
      tripId: TRIP_ID,
      memoryId: null,
      dayNumber: 2,
      stopId: input.stopId,
      durationSeconds: 4,
      width: 1280,
      height: 720,
      uploadedBy: { name: "Tom" },
      mine: true,
    });
    const row = await videos.find(input.id);
    expect(row?.storageKey).toBe(
      `trips/${TRIP_ID}/videos/${input.id}/40000000-0000-4000-8000-000000000001`,
    );
    expect(row?.posterKey).toBe(`${row?.storageKey ?? ""}-poster`);
    expect(storage.keys()).toEqual([row?.storageKey, row?.posterKey].sort());
    expect((await storage.get(row?.storageKey ?? ""))?.contentType).toBe("video/mp4");
  });

  it("MP4 con moov/udta/©xyz: se guarda como free, del mismo tamaño y aún legible", async () => {
    const { deps, tom, storage, videos } = setupMedios();
    const files = videoFiles({ withLocation: true });
    const input = videoInput();
    await uploadVideo(deps, tom, TRIP_ID, input, files);
    const row = await videos.find(input.id);
    const stored = await bytesOf(
      (await storage.get(row?.storageKey ?? ""))?.body as ReadableStream,
    );
    expect(stored.length).toBe(files.video.byteLength);
    expect(indexOfText(stored, COPYRIGHT_XYZ)).toBe(-1);
    expect(indexOfText(stored, "+40.4168")).toBe(-1);
    expect(indexOfText(stored, "udta")).toBe(-1);
    expect(indexOfText(stored, "free")).toBeGreaterThan(0);
    expect(indexOfText(stored, "mdat")).toBe(indexOfText(new Uint8Array(files.video), "mdat"));
    expect(inspectVideo(stored)?.durationSeconds).toBe(4);
    expect(row?.size).toBe(stored.length);
  });

  it("MOV con moov/meta (ISO6709): se guarda como free, del mismo tamaño y como quicktime", async () => {
    const { deps, tom, storage, videos } = setupMedios();
    const files = videoFiles({ kind: "mov", withLocation: true });
    const input = videoInput();
    await uploadVideo(deps, tom, TRIP_ID, input, files);
    const row = await videos.find(input.id);
    const got = await storage.get(row?.storageKey ?? "");
    const stored = await bytesOf(got?.body as ReadableStream);
    expect(got?.contentType).toBe("video/quicktime");
    expect(stored.length).toBe(files.video.byteLength);
    expect(indexOfText(stored, LOCATION_KEY)).toBe(-1);
    expect(indexOfText(stored, "ISO6709")).toBe(-1);
    expect(indexOfText(stored, "meta")).toBe(-1);
    expect(inspectVideo(stored)?.contentType).toBe("video/quicktime");
  });

  it("la duración que se guarda es la de mvhd, no la que diga el cliente", async () => {
    const { deps, tom } = setupMedios();
    const view = await uploadVideo(
      deps,
      tom,
      TRIP_ID,
      videoInput(),
      videoFiles({ durationSeconds: 7.25 }),
    );
    expect(view.durationSeconds).toBe(7.25);
  });

  it("30,5 s entra; 31 s da 422 VIDEO_TOO_LONG y no guarda nada", async () => {
    const { deps, tom, storage, videos } = setupMedios();
    await uploadVideo(deps, tom, TRIP_ID, videoInput(), videoFiles({ durationSeconds: 30.5 }));
    const input = videoInput();
    await expect(
      uploadVideo(deps, tom, TRIP_ID, input, videoFiles({ durationSeconds: 31 })),
    ).rejects.toMatchObject({ code: "VIDEO_TOO_LONG", status: 422 });
    expect(await videos.find(input.id)).toBeNull();
    expect(storage.keys()).toHaveLength(2);
  });

  it("sin ftyp, un PNG o un MP4 que no se puede recorrer dan 415", async () => {
    const { deps, tom, storage } = setupMedios();
    const good = videoFiles();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]).buffer;
    const truncated = good.video.slice(0, good.video.byteLength - 10);
    for (const video of [png, new ArrayBuffer(0), truncated]) {
      await expect(
        uploadVideo(deps, tom, TRIP_ID, videoInput(), { ...good, video }),
      ).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE", status: 415 });
    }
    expect(storage.keys()).toEqual([]);
  });

  it("una portada con APP1 Exif da 422 PHOTO_HAS_METADATA", async () => {
    const { deps, tom, storage } = setupMedios();
    await expect(
      uploadVideo(deps, tom, TRIP_ID, videoInput(), { ...videoFiles(), poster: exifJpeg() }),
    ).rejects.toMatchObject({ code: "PHOTO_HAS_METADATA", status: 422 });
    expect(storage.keys()).toEqual([]);
  });

  it("Solo ver no sube (403) y quien no es miembro, 404, antes de leer los ficheros", async () => {
    const { deps, vera, zed, storage } = setupMedios();
    let read = false;
    const source = () => {
      read = true;
      return Promise.resolve(videoFiles());
    };
    await expect(uploadVideo(deps, vera, TRIP_ID, videoInput(), source)).rejects.toMatchObject({
      status: 403,
    });
    await expect(uploadVideo(deps, zed, TRIP_ID, videoInput(), source)).rejects.toMatchObject({
      status: 404,
    });
    expect(read).toBe(false);
    expect(storage.keys()).toEqual([]);
  });

  it("la colocación tiene que ser del viaje (400)", async () => {
    const { deps, tom } = setupMedios();
    await expect(
      uploadVideo(deps, tom, TRIP_ID, videoInput({ stopId: OTHER_STOP_ID }), videoFiles()),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST", status: 400 });
    await expect(
      uploadVideo(deps, tom, TRIP_ID, videoInput({ dayNumber: 99 }), videoFiles()),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("repetir la misma subida devuelve lo guardado; otro contenido con ese id, 409", async () => {
    const { deps, tom, storage } = setupMedios();
    const input = videoInput();
    const first = await uploadVideo(deps, tom, TRIP_ID, input, videoFiles());
    expect(await uploadVideo(deps, tom, TRIP_ID, input, videoFiles())).toEqual(first);
    expect(storage.keys()).toHaveLength(2);
    await expect(
      uploadVideo(deps, tom, TRIP_ID, input, videoFiles({ durationSeconds: 5 })),
    ).rejects.toMatchObject({ code: "ID_CONFLICT", status: 409 });
    await expect(uploadVideo(deps, tom, TRIP_ID, input, videoFiles({}, 9))).rejects.toMatchObject({
      code: "ID_CONFLICT",
    });
    expect(storage.keys()).toHaveLength(2);
  });

  it("el id de un vídeo de otro viaje o de otra persona da 409 sin decir más", async () => {
    const { deps, tom, ana } = setupMedios();
    const input = videoInput();
    await uploadVideo(deps, tom, TRIP_ID, input, videoFiles());
    await expect(uploadVideo(deps, ana, TRIP_ID, input, videoFiles())).rejects.toMatchObject({
      code: "ID_CONFLICT",
    });
  });

  it("memoryId se rechaza hasta que existan los recuerdos (400)", async () => {
    const { deps, tom } = setupMedios();
    await expect(
      uploadVideo(
        deps,
        tom,
        TRIP_ID,
        videoInput({ memoryId: "60000000-0000-4000-8000-000000000001" }),
        videoFiles(),
      ),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
  });

  it("avisa al errorReporter, una vez por subida, si el total pasa de STORAGE_WARN_BYTES", async () => {
    const { deps, tom, ana, videos, reports } = setupMedios();
    let n = 0;
    const fill = async (count: number) => {
      for (let i = 0; i < count; i += 1) {
        n += 1;
        await videos.insert({
          id: `01900000-0000-7000-8e00-${String(900 + n).padStart(12, "0")}`,
          tripId: OTHER_TRIP_ID,
          uploadedBy: null,
          memoryId: null,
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
        });
      }
    };
    await uploadVideo(deps, tom, TRIP_ID, videoInput(), videoFiles());
    await fill(2); // 4 GB
    await uploadVideo(deps, tom, TRIP_ID, videoInput(), videoFiles());
    expect(reports).toHaveLength(0);
    await fill(3); // 10 GB
    await uploadVideo(deps, ana, TRIP_ID, videoInput(), videoFiles());
    expect(reports).toHaveLength(1);
    expect((reports[0] as Error).message).toContain(String(STORAGE_WARN_BYTES));
    await uploadVideo(deps, ana, TRIP_ID, videoInput(), videoFiles());
    expect(reports).toHaveLength(2);
  });

  it("un fallo al calcular el espacio no rompe la subida", async () => {
    const { deps, tom, videos } = setupMedios();
    videos.totalBytes = () => Promise.reject(new Error("base caída"));
    await expect(
      uploadVideo(deps, tom, TRIP_ID, videoInput(), videoFiles()),
    ).resolves.toBeDefined();
  });
});

describe("getVideoFile", () => {
  async function stored() {
    const ctx = setupMedios();
    const files = videoFiles({ mdatBytes: 4000 });
    const input = videoInput();
    await uploadVideo(ctx.deps, ctx.tom, TRIP_ID, input, files);
    return { ...ctx, input, total: files.video.byteLength };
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
});

describe("deleteVideo", () => {
  it("lo borra quien lo subió o el organizador: primero la fila, luego los ficheros", async () => {
    const { deps, tom, ana, sol, videos, storage } = setupMedios();
    const a = videoInput();
    const b = videoInput();
    await uploadVideo(deps, tom, TRIP_ID, a, videoFiles());
    await uploadVideo(deps, tom, TRIP_ID, b, videoFiles());
    await expect(deleteVideo(deps, sol, TRIP_ID, a.id)).rejects.toMatchObject({ status: 403 });
    await deleteVideo(deps, tom, TRIP_ID, a.id);
    expect(await videos.find(a.id)).toBeNull();
    expect(storage.keys()).toHaveLength(2);
    await deleteVideo(deps, ana, TRIP_ID, b.id);
    expect(storage.keys()).toEqual([]);
  });

  it("quien no es miembro, 404", async () => {
    const { deps, tom, zed } = setupMedios();
    const a = videoInput();
    await uploadVideo(deps, tom, TRIP_ID, a, videoFiles());
    await expect(deleteVideo(deps, zed, TRIP_ID, a.id)).rejects.toMatchObject({ status: 404 });
  });
});
