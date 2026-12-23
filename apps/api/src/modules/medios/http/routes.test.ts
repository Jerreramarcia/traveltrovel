import {
  DataExportSchema,
  InvitationSchema,
  PHOTO_MAX_BYTES,
  PhotoListSchema,
  PhotoSchema,
  THUMB_MAX_BYTES,
  TRIP_MAX_PHOTOS,
  TripSchema,
} from "@app/contracts";
import { jpegIptc, jpegXmp } from "@app/shared/testing";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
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

  const call = async (method: string, path: string, token?: string, body?: unknown) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined || body instanceof FormData
          ? {}
          : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined
        ? {}
        : { body: body instanceof FormData ? body : JSON.stringify(body) }),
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
    image?: Uint8Array<ArrayBuffer>;
    thumb?: Uint8Array<ArrayBuffer>;
  };
  const upload = async (who: { token: string }, fields: Fields = {}) => {
    const form = new FormData();
    form.append("id", fields.id ?? newId());
    form.append("takenAt", fields.takenAt ?? "2027-03-11T09:15");
    form.append("dayNumber", fields.dayNumber ?? "2");
    form.append("stopId", fields.stopId ?? stopId);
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
