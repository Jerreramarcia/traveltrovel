import {
  DataExportSchema,
  DiaryListSchema,
  MemorySchema,
  StopMediaListSchema,
  InvitationSchema,
  PHOTO_MAX_BYTES,
  PhotoListSchema,
  PhotoSchema,
  THUMB_MAX_BYTES,
  TRIP_MAX_PHOTOS,
  TripSchema,
  VIDEO_MAX_BYTES,
  VideoSchema,
} from "@app/contracts";
import { jpegIptc, jpegXmp } from "@app/shared/testing";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { inspectVideo } from "../../../platform/video.js";
import {
  COPYRIGHT_XYZ,
  fakeVideo,
  indexOfText,
  LOCATION_KEY,
  type FakeVideoOptions,
} from "../../../platform/testing/video-fixtures.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const PLACE = (name: string) => ({
  name,
  address: "Japón",
  lat: 35.0116,
  lng: 135.7681,
  source: "search",
  ref: null,
});
const TRIP = {
  name: "Kioto en grupo",
  destination: PLACE("Kioto"),
  startDate: "2027-03-10",
  endDate: "2027-03-17",
  currency: "EUR",
};
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02];
// SOI, APP1 "Exif\0\0" (lo deja la cámara, con o sin GPS) y SOS.
const JPEG_EXIF_HEAD = [
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02,
];
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const withHead = (head: number[], size: number, fill = 0) => {
  const bytes = new Uint8Array(size).fill(fill);
  bytes.set(head);
  return bytes;
};
const jpegOf = (size: number, fill = 0) => withHead(JPEG_HEAD, size, fill);

let ids = 0;
const newId = () => `01900000-0000-7000-8000-${String(++ids).padStart(12, "0")}`;

async function setup() {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse("2026-12-20T12:00:00Z");
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    ...identidad,
    now: () => identidad.clock.now,
  });

  const call = async (
    method: string,
    path: string,
    token?: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ) =>
    await app.request(path, {
      method,
      headers: {
        ...extraHeaders,
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined || body instanceof FormData || body instanceof Uint8Array
          ? {}
          : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined
        ? {}
        : {
            body:
              body instanceof FormData || body instanceof Uint8Array
                ? (body as BodyInit)
                : JSON.stringify(body),
          }),
    });

  async function person(email: string, name: string) {
    await call("POST", "/v1/identidad/registro", undefined, {
      name,
      email,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    await call("POST", "/v1/identidad/verificar", undefined, {
      email,
      code: identidad.auth.readCode(email),
    });
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    return { token: session.value.accessToken };
  }

  const ana = await person("ana@example.test", "Ana");
  const tom = await person("tom@example.test", "Tom");
  const sol = await person("sol@example.test", "Sol");
  const vera = await person("vera@example.test", "Vera");
  const zed = await person("zed@example.test", "Zed");
  const newTrip = async (who: { token: string }) => {
    const trip = TripSchema.parse(await (await call("POST", "/v1/viajes", who.token, TRIP)).json());
    const added = await call("POST", `/v1/viajes/${trip.id}/paradas`, who.token, {
      place: PLACE("Kinkaku-ji"),
      dayNumber: 2,
    });
    expect(added.status).toBe(201);
    const stop = TripSchema.parse(await added.json()).days.flatMap((d) => d.stops)[0];
    return { trip, stopId: stop?.id ?? "" };
  };
  const { trip, stopId } = await newTrip(ana);
  const other = await newTrip(zed);
  const base = `/v1/viajes/${trip.id}`;
  const join = async (who: { token: string }, role: "traveler" | "spender" | "viewer") => {
    const put = await call("PUT", `${base}/invitaciones/enlace`, ana.token, { role });
    const url = InvitationSchema.parse(await put.json()).url;
    const res = await call(
      "POST",
      `/v1/invitaciones/${url.slice(url.lastIndexOf("/") + 1)}/aceptar`,
      who.token,
    );
    expect(res.status).toBe(200);
  };
  await join(tom, "traveler");
  await join(sol, "spender");
  await join(vera, "viewer");

  type Fields = {
    id?: string;
    takenAt?: string;
    dayNumber?: string;
    stopId?: string;
    memoryId?: string;
    image?: Uint8Array<ArrayBuffer>;
    thumb?: Uint8Array<ArrayBuffer>;
  };
  const upload = async (who: { token: string }, fields: Fields = {}) => {
    const form = new FormData();
    form.append("id", fields.id ?? newId());
    form.append("takenAt", fields.takenAt ?? "2027-03-11T09:15");
    form.append("dayNumber", fields.dayNumber ?? "2");
    form.append("stopId", fields.stopId ?? stopId);
    if (fields.memoryId) form.append("memoryId", fields.memoryId);
    form.append("width", "2048");
    form.append("height", "1536");
    form.append(
      "image",
      new File([fields.image ?? jpegOf(4096)], "foto.jpg", { type: "image/jpeg" }),
    );
    form.append(
      "thumb",
      new File([fields.thumb ?? jpegOf(512)], "mini.jpg", { type: "image/jpeg" }),
    );
    return await call("POST", `${base}/fotos`, who.token, form);
  };
  const uploaded = async (who: { token: string }, fields: Fields = {}) => {
    const res = await upload(who, fields);
    expect(res.status).toBe(201);
    return PhotoSchema.parse(await res.json());
  };
  return {
    call,
    base,
    trip,
    stopId,
    otherStopId: other.stopId,
    ana,
    tom,
    sol,
    vera,
    zed,
    upload,
    uploaded,
    storage: identidad.fileStorage,
    photoRepository: identidad.photoRepository,
    videoRepository: identidad.videoRepository,
    memoryRepository: identidad.memoryRepository,
    planMediaRepository: identidad.planMediaRepository,
  };
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;

describe("fotos: subir", () => {
  it("una foto con segmento APP1 Exif o XMP, o APP13 IPTC, da 422 PHOTO_HAS_METADATA y no guarda nada", async () => {
    const { call, base, ana, upload, storage } = await setup();
    for (const fields of [
      { image: withHead(JPEG_EXIF_HEAD, 4096) },
      { thumb: withHead(JPEG_EXIF_HEAD, 512) },
      { image: jpegXmp() },
      { thumb: jpegIptc() },
    ]) {
      const res = await upload(ana, fields);
      expect(res.status).toBe(422);
      expect(await errorCode(res)).toBe("PHOTO_HAS_METADATA");
    }
    expect(storage.keys()).toEqual([]);
    const list = PhotoListSchema.parse(
      await (await call("GET", `${base}/fotos`, ana.token)).json(),
    );
    expect(list.photos).toEqual([]);
  });

  it("viewer no sube (403); spender sí (201)", async () => {
    const { sol, vera, upload, uploaded } = await setup();
    const res = await upload(vera);
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("FORBIDDEN");
    const photo = await uploaded(sol);
    expect(photo).toMatchObject({ uploadedBy: { name: "Sol" }, mine: true, dayNumber: 2 });
  });

  it("quien no es del viaje recibe 404", async () => {
    const { call, base, zed, upload } = await setup();
    expect((await upload(zed)).status).toBe(404);
    expect((await call("GET", `${base}/fotos`, zed.token)).status).toBe(404);
  });

  it("una foto de 1 MB con miniatura de 100 KB entra; 1 byte más en cualquiera, 413", async () => {
    const { ana, upload, uploaded, storage } = await setup();
    await uploaded(ana, { image: jpegOf(PHOTO_MAX_BYTES), thumb: jpegOf(THUMB_MAX_BYTES) });
    for (const fields of [
      { image: jpegOf(PHOTO_MAX_BYTES + 1) },
      { thumb: jpegOf(THUMB_MAX_BYTES + 1) },
    ]) {
      const res = await upload(ana, fields);
      expect(res.status).toBe(413);
      expect(await errorCode(res)).toBe("FILE_TOO_LARGE");
    }
    expect(storage.keys()).toHaveLength(2);
  });

  it("un PNG como foto da 415 UNSUPPORTED_FILE_TYPE", async () => {
    const { ana, upload, storage } = await setup();
    for (const fields of [{ image: withHead(PNG_HEAD, 64) }, { thumb: withHead(PNG_HEAD, 64) }]) {
      const res = await upload(ana, fields);
      expect(res.status).toBe(415);
      expect(await errorCode(res)).toBe("UNSUPPORTED_FILE_TYPE");
    }
    expect(storage.keys()).toEqual([]);
  });

  it("takenAt con una fecha que no existe da 400 INVALID_REQUEST", async () => {
    const { ana, upload } = await setup();
    const res = await upload(ana, { takenAt: "2026-13-45T10:30" });
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("INVALID_REQUEST");
  });

  it(`la foto ${String(TRIP_MAX_PHOTOS + 1)} del viaje da 422 TOO_MANY_PHOTOS`, async () => {
    const { trip, ana, upload, photoRepository } = await setup();
    for (let i = 0; i < TRIP_MAX_PHOTOS; i += 1) {
      await photoRepository.insert({
        id: newId(),
        tripId: trip.id,
        uploadedBy: null,
        dayNumber: null,
        stopId: null,
        memoryId: null,
        takenAt: null,
        storageKey: `k${String(i)}`,
        thumbKey: `k${String(i)}-thumb`,
        width: 1,
        height: 1,
        size: 1,
        createdAt: new Date(),
      });
    }
    const res = await upload(ana);
    expect(res.status).toBe(422);
    expect(await errorCode(res)).toBe("TOO_MANY_PHOTOS");
  });

  it("mismo id dos veces: el mismo 201; con otros bytes, 409 ID_CONFLICT", async () => {
    const { ana, upload } = await setup();
    const id = newId();
    const first = await upload(ana, { id });
    const again = await upload(ana, { id });
    expect([first.status, again.status]).toEqual([201, 201]);
    expect(await again.json()).toEqual(await first.json());
    const conflict = await upload(ana, { id, image: jpegOf(4096, 1) });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({
      error: { code: "ID_CONFLICT", message: "Ese id ya está en uso" },
    });
  });
});

describe("fotos: leer", () => {
  it("la lista pagina con limit=2 y nextCursor, y deja las sin takenAt al final", async () => {
    const { call, base, ana, tom, uploaded } = await setup();
    const form = new FormData();
    form.append("id", newId());
    form.append("width", "10");
    form.append("height", "10");
    form.append("image", new File([jpegOf(64)], "a.jpg"));
    form.append("thumb", new File([jpegOf(64)], "b.jpg"));
    const noDate = PhotoSchema.parse(
      await (await call("POST", `${base}/fotos`, tom.token, form)).json(),
    );
    expect(noDate).toMatchObject({ takenAt: null, dayNumber: null, stopId: null });
    const late = await uploaded(ana, { takenAt: "2027-03-12T08:00" });
    const early = await uploaded(tom, { takenAt: "2027-03-10T20:30" });

    const first = PhotoListSchema.parse(
      await (await call("GET", `${base}/fotos?limit=2`, ana.token)).json(),
    );
    expect(first.photos.map((p) => p.id)).toEqual([early.id, late.id]);
    expect(first.nextCursor).not.toBeNull();
    const second = PhotoListSchema.parse(
      await (
        await call(
          "GET",
          `${base}/fotos?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? "")}`,
          ana.token,
        )
      ).json(),
    );
    expect(second.photos.map((p) => p.id)).toEqual([noDate.id]);
    expect(second.nextCursor).toBeNull();
    const bad = await call("GET", `${base}/fotos?cursor=basura`, ana.token);
    expect(bad.status).toBe(400);
  });

  it("la grande y la miniatura se descargan con image/jpeg, ETag, Cache-Control y nosniff", async () => {
    const { call, base, ana, tom, uploaded } = await setup();
    const image = jpegOf(4096, 3);
    const thumb = jpegOf(512, 4);
    const photo = await uploaded(ana, { image, thumb });
    for (const [path, bytes] of [
      ["imagen", image],
      ["miniatura", thumb],
    ] as const) {
      const got = await call("GET", `${base}/fotos/${photo.id}/${path}`, tom.token);
      expect(got.status).toBe(200);
      expect(got.headers.get("content-type")).toBe("image/jpeg");
      expect(got.headers.get("etag")).toBe(`"${photo.id}"`);
      expect(got.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
      expect(got.headers.get("x-content-type-options")).toBe("nosniff");
      expect(got.headers.get("content-disposition")).toBe("inline");
      expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes);
    }
  });
});

describe("fotos: recolocar y borrar", () => {
  it("PATCH con una stopId de otro viaje da 400; con una del viaje, 200", async () => {
    const { call, base, ana, stopId, otherStopId, uploaded } = await setup();
    const photo = await uploaded(ana, { dayNumber: "3", stopId });
    const bad = await call("PATCH", `${base}/fotos/${photo.id}`, ana.token, {
      dayNumber: 2,
      stopId: otherStopId,
    });
    expect(bad.status).toBe(400);
    expect(await errorCode(bad)).toBe("INVALID_REQUEST");
    const ok = await call("PATCH", `${base}/fotos/${photo.id}`, ana.token, {
      dayNumber: 2,
      stopId,
    });
    expect(ok.status).toBe(200);
    expect(PhotoSchema.parse(await ok.json())).toMatchObject({ dayNumber: 2, stopId });
  });

  it("borrar una foto ajena: 403 a un traveler y 204 al organizador, con sus ficheros", async () => {
    const { call, base, ana, tom, sol, uploaded, storage } = await setup();
    const photo = await uploaded(sol);
    const denied = await call("DELETE", `${base}/fotos/${photo.id}`, tom.token);
    expect(denied.status).toBe(403);
    expect(await errorCode(denied)).toBe("FORBIDDEN");
    expect((await call("DELETE", `${base}/fotos/${photo.id}`, ana.token)).status).toBe(204);
    expect(storage.keys()).toEqual([]);
    expect((await call("GET", `${base}/fotos/${photo.id}/imagen`, ana.token)).status).toBe(404);
  });

  it("borrar el viaje borra el prefijo trips/<viaje>/photos/", async () => {
    const { call, base, trip, ana, uploaded, storage } = await setup();
    await uploaded(ana);
    expect((await call("DELETE", base, ana.token)).status).toBe(204);
    expect(storage.keys().filter((k) => k.startsWith(`trips/${trip.id}/`))).toEqual([]);
  });
});

describe("fotos: cuenta borrada y exportación", () => {
  it("AccountDeleted deja la foto con uploadedBy: null", async () => {
    const { call, base, ana, tom, uploaded } = await setup();
    const photo = await uploaded(tom);
    const res = await call("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" });
    expect(res.status).toBe(204);
    const list = PhotoListSchema.parse(
      await (await call("GET", `${base}/fotos`, ana.token)).json(),
    );
    expect(list.photos.map((p) => [p.id, p.uploadedBy])).toEqual([[photo.id, null]]);
  });

  it("la descarga de datos trae las fotos que subió la persona, sin imágenes", async () => {
    const { call, ana, uploaded } = await setup();
    const photo = await uploaded(ana);
    const res = await call("GET", "/v1/perfil/yo/datos", ana.token);
    expect(res.status).toBe(200);
    const data = DataExportSchema.parse(await res.json());
    expect(data.medios?.photos).toHaveLength(1);
    expect(data.medios?.photos[0]).toMatchObject({ id: photo.id, takenAt: photo.takenAt });
    expect(data.medios?.photos[0]).not.toHaveProperty("storageKey");
  });
});

describe("vídeos", () => {
  async function videoSetup() {
    const ctx = await setup();
    const { call, base, stopId } = ctx;
    const mp4 = (options: FakeVideoOptions = {}) => fakeVideo(options) as Uint8Array<ArrayBuffer>;
    type VideoFields = {
      id?: string;
      video?: Uint8Array<ArrayBuffer>;
      poster?: Uint8Array<ArrayBuffer>;
      type?: string;
    };
    /** Paso 1: metadatos y portada. */
    const createStep = async (who: { token: string }, fields: VideoFields = {}, trip = base) => {
      const form = new FormData();
      form.append("id", fields.id ?? newId());
      form.append("takenAt", "2027-03-11T09:15");
      form.append("dayNumber", "2");
      form.append("stopId", stopId);
      form.append("durationSeconds", "4");
      form.append("width", "1280");
      form.append("height", "720");
      form.append(
        "poster",
        new File([fields.poster ?? jpegOf(512)], "portada.jpg", { type: "image/jpeg" }),
      );
      const res = await call("POST", `${trip}/videos`, who.token, form);
      return { res, id: form.get("id") as string };
    };
    /** Paso 2: el vídeo tal cual en el cuerpo. */
    const putStep = async (
      who: { token: string },
      id: string,
      video: Uint8Array<ArrayBuffer> = mp4(),
      type = "video/mp4",
      trip = base,
    ) =>
      await call("PUT", `${trip}/videos/${id}/video`, who.token, video, { "content-type": type });
    /** Los dos pasos; si el primero falla, su respuesta. */
    const uploadVideo = async (who: { token: string }, fields: VideoFields = {}, trip = base) => {
      const created = await createStep(who, fields, trip);
      if (created.res.status !== 201) return created.res;
      return await putStep(who, created.id, fields.video, fields.type, trip);
    };
    const uploadedVideo = async (who: { token: string }, fields: VideoFields = {}) => {
      const res = await uploadVideo(who, fields);
      expect(res.status).toBe(200);
      return VideoSchema.parse(await res.json());
    };
    const storedBytes = async (key: string) =>
      new Uint8Array(
        await new Response((await ctx.storage.get(key))?.body as ReadableStream).arrayBuffer(),
      );
    return { ...ctx, mp4, createStep, putStep, uploadVideo, uploadedVideo, storedBytes };
  }

  it("sube un vídeo en dos pasos, devuelve su vista y no enseña claves", async () => {
    const { ana, createStep, putStep, trip, storage } = await videoSetup();
    const { res, id } = await createStep(ana);
    expect(res.status).toBe(201);
    expect(VideoSchema.parse(await res.json())).toMatchObject({ id, ready: false });
    expect(storage.keys()).toHaveLength(1);
    const done = await putStep(ana, id);
    expect(done.status).toBe(200);
    const video = VideoSchema.parse(await done.json());
    expect(video).toMatchObject({
      ready: true,
      tripId: trip.id,
      durationSeconds: 4,
      width: 1280,
      height: 720,
      mine: true,
      uploadedBy: { name: "Ana" },
    });
    expect(JSON.stringify(video)).not.toContain("trips/");
    expect(storage.keys()).toHaveLength(2);
  });

  it("MP4 con moov/udta/©xyz y MOV con moov/meta (ISO6709) se guardan como free, del mismo tamaño", async () => {
    const { ana, uploadedVideo, mp4, storedBytes, storage } = await videoSetup();
    for (const options of [
      { withLocation: true },
      { kind: "mov", withLocation: true },
    ] as FakeVideoOptions[]) {
      const source = mp4(options);
      const video = await uploadedVideo(ana, { video: source });
      const key = storage.keys().find((k) => k.includes(video.id) && !k.endsWith("-poster")) ?? "";
      const stored = await storedBytes(key);
      expect(stored.length).toBe(source.length);
      expect(indexOfText(stored, COPYRIGHT_XYZ)).toBe(-1);
      expect(indexOfText(stored, LOCATION_KEY)).toBe(-1);
      expect(indexOfText(stored, "ISO6709")).toBe(-1);
      expect(indexOfText(stored, "udta")).toBe(-1);
      expect(indexOfText(stored, "meta")).toBe(-1);
      expect(indexOfText(stored, "mdat")).toBe(indexOfText(source, "mdat"));
      expect(inspectVideo(stored)).not.toBeNull();
    }
  });

  it("31 s da 422 VIDEO_TOO_LONG; un PNG o un fichero sin ftyp, 415; portada con Exif, 422", async () => {
    const { ana, uploadVideo, mp4, storage } = await videoSetup();
    const tooLong = await uploadVideo(ana, { video: mp4({ durationSeconds: 31 }) });
    expect(tooLong.status).toBe(422);
    expect(await errorCode(tooLong)).toBe("VIDEO_TOO_LONG");
    const png = await uploadVideo(ana, { video: withHead(PNG_HEAD, 2048) });
    expect(png.status).toBe(415);
    expect(await errorCode(png)).toBe("UNSUPPORTED_FILE_TYPE");
    const noFtyp = await uploadVideo(ana, { video: new Uint8Array(2048).fill(1) });
    expect(noFtyp.status).toBe(415);
    // Los tres vídeos rechazados dejan solo su portada (la fila sigue pendiente).
    expect(storage.keys().every((k) => k.endsWith("-poster"))).toBe(true);
    expect(storage.keys()).toHaveLength(3);
    const before = storage.keys().length;
    const exif = await uploadVideo(ana, { poster: withHead(JPEG_EXIF_HEAD, 512) });
    expect(exif.status).toBe(422);
    expect(await errorCode(exif)).toBe("PHOTO_HAS_METADATA");
    expect(storage.keys()).toHaveLength(before);
  });

  it("50 MB entran; 1 byte más, 413 FILE_TOO_LARGE", async () => {
    const { ana, uploadVideo } = await videoSetup();
    const base = fakeVideo({ mdatBytes: 0 }).length;
    const exact = fakeVideo({ mdatBytes: VIDEO_MAX_BYTES - base }) as Uint8Array<ArrayBuffer>;
    expect(exact.length).toBe(VIDEO_MAX_BYTES);
    expect((await uploadVideo(ana, { video: exact })).status).toBe(200);
    const over = fakeVideo({ mdatBytes: VIDEO_MAX_BYTES - base + 1 }) as Uint8Array<ArrayBuffer>;
    const res = await uploadVideo(ana, { video: over });
    expect(res.status).toBe(413);
    expect(await errorCode(res)).toBe("FILE_TOO_LARGE");
  });

  it("una portada de más de 100 KB, 413; un cuerpo muy por encima del tope se corta antes de leerlo", async () => {
    const { ana, createStep } = await videoSetup();
    for (const extra of [1, 20_000]) {
      const { res } = await createStep(ana, { poster: jpegOf(THUMB_MAX_BYTES + extra) });
      expect(res.status).toBe(413);
      expect(await errorCode(res)).toBe("FILE_TOO_LARGE");
    }
  });

  it("el PUT de más de 50 MB se corta por Content-Length (413)", async () => {
    const { ana, createStep, putStep, storage } = await videoSetup();
    const { id } = await createStep(ana);
    const res = await putStep(ana, id, new Uint8Array(VIDEO_MAX_BYTES + 20_000));
    expect(res.status).toBe(413);
    expect(storage.keys()).toHaveLength(1);
  });

  it("viewer no sube (403); quien no es del viaje, 404", async () => {
    const { vera, zed, sol, uploadVideo } = await videoSetup();
    expect((await uploadVideo(vera)).status).toBe(403);
    expect((await uploadVideo(zed)).status).toBe(404);
    expect((await uploadVideo(sol)).status).toBe(200);
  });

  it("paso 1 repetido: el mismo 201; otra portada, 409; PUT sobre uno listo, 409", async () => {
    const { ana, createStep, putStep, storage } = await videoSetup();
    const { res, id } = await createStep(ana);
    const again = await createStep(ana, { id });
    expect(again.res.status).toBe(201);
    expect(await again.res.json()).toEqual(await res.json());
    const other = await createStep(ana, { id, poster: jpegOf(512, 9) });
    expect(other.res.status).toBe(409);
    expect(await errorCode(other.res)).toBe("ID_CONFLICT");
    expect(storage.keys()).toHaveLength(1);
    expect((await putStep(ana, id)).status).toBe(200);
    const second = await putStep(ana, id);
    expect(second.status).toBe(409);
    expect(await errorCode(second)).toBe("ID_CONFLICT");
  });

  it("una pendiente: el vídeo da 404, solo la sube quien la creó y el PUT no cuenta para el límite", async () => {
    const { ana, tom, createStep, putStep, call, base } = await videoSetup();
    const { id } = await createStep(tom);
    expect((await call("GET", `${base}/videos/${id}/video`, tom.token)).status).toBe(404);
    expect((await call("GET", `${base}/videos/${id}/video`, ana.token)).status).toBe(404);
    expect((await call("GET", `${base}/videos/${id}/portada`, ana.token)).status).toBe(404);
    expect((await call("GET", `${base}/videos/${id}/portada`, tom.token)).status).toBe(200);
    expect((await putStep(ana, id)).status).toBe(404);
    expect((await putStep(tom, id)).status).toBe(200);
    expect((await call("GET", `${base}/videos/${id}/video`, ana.token)).status).toBe(200);
  });

  it("las subidas de fotos y vídeos comparten el límite de 30 por minuto", async () => {
    const { ana, upload, uploadVideo } = await videoSetup();
    for (let i = 0; i < 15; i += 1) expect((await upload(ana)).status).toBe(201);
    for (let i = 0; i < 15; i += 1) expect((await uploadVideo(ana)).status).toBe(200);
    const res = await uploadVideo(ana);
    expect(res.status).toBe(429);
  });

  it("mover vídeos comparte con las fotos el límite de 30 por minuto", async () => {
    const { ana, call, base, uploadedVideo, uploaded } = await videoSetup();
    const video = await uploadedVideo(ana);
    const photo = await uploaded(ana);
    const nowhere = { dayNumber: null, stopId: null };
    const move = (path: string) => call("PATCH", `${base}/${path}`, ana.token, nowhere);
    for (let i = 0; i < 15; i += 1) {
      expect((await move(`videos/${video.id}`)).status).toBe(200);
      expect((await move(`fotos/${photo.id}`)).status).toBe(200);
    }
    const res = await move(`videos/${video.id}`);
    expect(res.status).toBe(429);
    expect(await errorCode(res)).toBe("RATE_LIMITED");
  });

  describe("descarga", () => {
    it("Range bytes=0-1023: 206, Content-Range y 1024 bytes; sin Range, 200 entero; fuera, 416", async () => {
      const { ana, tom, vera, call, base, uploadedVideo, mp4 } = await videoSetup();
      const source = mp4({ mdatBytes: 5000 });
      const video = await uploadedVideo(ana, { video: source });
      const url = `${base}/videos/${video.id}/video`;
      const ranged = await call("GET", url, tom.token, undefined, { Range: "bytes=0-1023" });
      expect(ranged.status).toBe(206);
      expect(ranged.headers.get("Content-Range")).toBe(`bytes 0-1023/${String(source.length)}`);
      expect(ranged.headers.get("Accept-Ranges")).toBe("bytes");
      expect(ranged.headers.get("Content-Length")).toBe("1024");
      expect(new Uint8Array(await ranged.arrayBuffer())).toEqual(source.slice(0, 1024));

      const tail = await call("GET", url, tom.token, undefined, { Range: "bytes=-100" });
      expect(tail.status).toBe(206);
      expect(tail.headers.get("Content-Range")).toBe(
        `bytes ${String(source.length - 100)}-${String(source.length - 1)}/${String(source.length)}`,
      );

      const whole = await call("GET", url, vera.token);
      expect(whole.status).toBe(200);
      expect(whole.headers.get("Content-Type")).toBe("video/mp4");
      expect(whole.headers.get("Accept-Ranges")).toBe("bytes");
      expect(whole.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(whole.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
      expect(new Uint8Array(await whole.arrayBuffer())).toEqual(source);

      const outside = await call("GET", url, tom.token, undefined, {
        Range: `bytes=${String(source.length)}-`,
      });
      expect(outside.status).toBe(416);
      expect(outside.headers.get("Content-Range")).toBe(`bytes */${String(source.length)}`);
      expect(await errorCode(outside)).toBe("INVALID_REQUEST");
    });

    it("un MOV se sirve como video/quicktime; la portada, como image/jpeg", async () => {
      const { ana, call, base, uploadedVideo, mp4 } = await videoSetup();
      const video = await uploadedVideo(ana, {
        video: mp4({ kind: "mov" }),
        type: "video/quicktime",
      });
      const mov = await call("GET", `${base}/videos/${video.id}/video`, ana.token);
      expect(mov.headers.get("Content-Type")).toBe("video/quicktime");
      const poster = await call("GET", `${base}/videos/${video.id}/portada`, ana.token);
      expect(poster.status).toBe(200);
      expect(poster.headers.get("Content-Type")).toBe("image/jpeg");
      expect(poster.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect((await poster.arrayBuffer()).byteLength).toBe(512);
    });

    it("quien no es del viaje, sin sesión o con un id de otro viaje: 404 o 401", async () => {
      const { ana, zed, call, base, uploadedVideo, trip } = await videoSetup();
      const video = await uploadedVideo(ana);
      const url = `${base}/videos/${video.id}/video`;
      expect((await call("GET", url, zed.token)).status).toBe(404);
      expect((await call("GET", url)).status).toBe(401);
      expect((await call("GET", `${base}/videos/${newId()}/video`, ana.token)).status).toBe(404);
      expect(trip.id).toBeDefined();
    });
  });

  it("borrar: 403 a un traveler ajeno, 204 al organizador, con sus ficheros", async () => {
    const { ana, tom, sol, call, base, uploadedVideo, storage } = await videoSetup();
    const video = await uploadedVideo(tom);
    const url = `${base}/videos/${video.id}`;
    expect((await call("DELETE", url, sol.token)).status).toBe(403);
    expect((await call("DELETE", url, ana.token)).status).toBe(204);
    expect(storage.keys()).toEqual([]);
    expect((await call("GET", `${url}/video`, ana.token)).status).toBe(404);
  });

  it("borrar el viaje borra el prefijo trips/<viaje>/videos/", async () => {
    const { ana, call, base, uploadedVideo, storage } = await videoSetup();
    await uploadedVideo(ana);
    expect((await call("DELETE", base, ana.token)).status).toBe(204);
    expect(storage.keys()).toEqual([]);
  });

  it("AccountDeleted deja el vídeo con uploadedBy null", async () => {
    const { ana, tom, call, uploadedVideo, videoRepository } = await videoSetup();
    const video = await uploadedVideo(tom);
    expect(
      (await call("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" })).status,
    ).toBe(204);
    expect((await videoRepository.find(video.id))?.uploadedBy).toBeNull();
    expect(ana.token).toBeDefined();
  });

  it("la descarga de datos trae los vídeos que subió la persona, sin ficheros", async () => {
    const { ana, call, uploadedVideo } = await videoSetup();
    const video = await uploadedVideo(ana);
    const data = DataExportSchema.parse(
      await (await call("GET", "/v1/perfil/yo/datos", ana.token)).json(),
    );
    expect(data.medios?.videos).toHaveLength(1);
    expect(data.medios?.videos?.[0]).toMatchObject({ id: video.id, durationSeconds: 4 });
    expect(data.medios?.videos?.[0]).not.toHaveProperty("storageKey");
  });
});

describe("recuerdos, diario y medios por parada", () => {
  const memoryBody = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    note: "  Atardecer  ",
    dayNumber: 2,
    stopId: null,
    visibility: "group",
    ...extra,
  });

  it("crea un recuerdo, sube dos fotos con su memoryId y el diario da una entrada con la nota y las dos", async () => {
    const { call, base, tom, ana, uploaded, upload } = await setup();
    const memoryId = newId();
    const created = await call("POST", `${base}/recuerdos`, tom.token, memoryBody(memoryId));
    expect(created.status).toBe(201);
    expect(MemorySchema.parse(await created.json())).toMatchObject({
      id: memoryId,
      note: "Atardecer",
      author: { name: "Tom" },
      mine: true,
    });
    const a = await uploaded(tom, { memoryId });
    const b = await uploaded(tom, { memoryId });
    // El recuerdo es de Tom: Ana no puede subir a él.
    expect((await upload(ana, { memoryId })).status).toBe(404);
    const loose = await uploaded(ana);

    const diary = DiaryListSchema.parse(
      await (await call("GET", `${base}/diario`, ana.token)).json(),
    );
    expect(diary.entries).toHaveLength(2);
    const withNote = diary.entries.find((e) => e.memory?.id === memoryId);
    expect(
      withNote?.media.map((m) => (m.kind === "photo" ? m.photo.id : m.video.id)).sort(),
    ).toEqual([a.id, b.id].sort());
    const bare = diary.entries.find((e) => e.memory === null);
    expect(bare?.author).toEqual({ name: "Ana" });
    expect(bare?.media[0]).toMatchObject({ kind: "photo", photo: { id: loose.id } });
    const day3 = DiaryListSchema.parse(
      await (await call("GET", `${base}/diario?dayNumber=3`, ana.token)).json(),
    );
    expect(day3.entries).toEqual([]);
  });

  it("un recuerdo private no sale a otra persona (diario, lista, imagen y miniatura dan 404) y vuelve al hacerlo group", async () => {
    const { call, base, tom, ana, uploaded } = await setup();
    const memoryId = newId();
    await call(
      "POST",
      `${base}/recuerdos`,
      tom.token,
      memoryBody(memoryId, { visibility: "private" }),
    );
    const photo = await uploaded(tom, { memoryId });
    const seenBy = async (who: { token: string }) =>
      DiaryListSchema.parse(await (await call("GET", `${base}/diario`, who.token)).json());
    expect((await seenBy(ana)).entries).toEqual([]);
    expect((await seenBy(tom)).entries).toHaveLength(1);
    for (const path of ["imagen", "miniatura"]) {
      expect((await call("GET", `${base}/fotos/${photo.id}/${path}`, ana.token)).status).toBe(404);
      expect((await call("GET", `${base}/fotos/${photo.id}/${path}`, tom.token)).status).toBe(200);
    }
    expect(
      (await call("PATCH", `${base}/recuerdos/${memoryId}`, ana.token, { note: "x" })).status,
    ).toBe(404);
    const patched = await call("PATCH", `${base}/recuerdos/${memoryId}`, tom.token, {
      visibility: "group",
    });
    expect(patched.status).toBe(200);
    expect((await seenBy(ana)).entries).toHaveLength(1);
  });

  it("medios-por-parada agrupa por parada y borrar el recuerdo borra sus fotos (filas y R2)", async () => {
    const { call, base, tom, ana, stopId, uploaded, storage, photoRepository } = await setup();
    const memoryId = newId();
    await call("POST", `${base}/recuerdos`, tom.token, memoryBody(memoryId));
    const inMemory = await uploaded(tom, { memoryId });
    const loose = await uploaded(tom);
    const grouped = StopMediaListSchema.parse(
      await (await call("GET", `${base}/medios-por-parada`, ana.token)).json(),
    );
    expect(grouped.stops).toHaveLength(1);
    expect(grouped.stops[0]?.stopId).toBe(stopId);
    expect(grouped.stops[0]?.photos.map((p) => p.id).sort()).toEqual(
      [inMemory.id, loose.id].sort(),
    );

    expect((await call("DELETE", `${base}/recuerdos/${memoryId}`, tom.token)).status).toBe(204);
    expect(await photoRepository.find(inMemory.id)).toBeNull();
    expect(await photoRepository.find(loose.id)).not.toBeNull();
    expect(storage.keys()).toHaveLength(2);
    expect((await call("DELETE", `${base}/recuerdos/${memoryId}`, tom.token)).status).toBe(404);
  });
});
