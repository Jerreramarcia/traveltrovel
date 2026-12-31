import { TRIP_MAX_PHOTOS } from "@app/contracts";
import { jpegIos, jpegIosStripped, jpegIptc, jpegXmp } from "@app/shared/testing";
import { describe, expect, it, vi } from "vitest";
import {
  exifJpeg,
  files,
  jpegOf,
  newPhotoId,
  OTHER_STOP_ID,
  OTHER_TRIP_ID,
  photoInput,
  setupMedios,
  STOP_ID,
  TRIP_ID,
} from "../testing/use-case-setup.js";
import {
  deletePhoto,
  getPhotoFile,
  listPhotos,
  updatePhoto,
  uploadPhoto,
} from "./photo-use-cases.js";

const code = (e: unknown) => (e as { code?: string }).code;
const status = (e: unknown) => (e as { status?: number }).status;

async function rejects(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (error) {
    return error;
  }
  throw new Error("se esperaba un error");
}

const bytesOf = async (body: ReadableStream) =>
  new Uint8Array(await new Response(body).arrayBuffer());

describe("uploadPhoto", () => {
  it("guarda la grande y la miniatura bajo trips/<viaje>/photos/<id>/ y devuelve la foto", async () => {
    const { deps, tom, storage, repo } = setupMedios();
    const input = photoInput();
    const photo = await uploadPhoto(deps, tom, TRIP_ID, input, files(7));
    expect(photo).toEqual({
      id: input.id,
      tripId: TRIP_ID,
      dayNumber: 2,
      stopId: STOP_ID,
      takenAt: "2027-03-11T09:15",
      width: 2048,
      height: 1536,
      uploadedBy: { name: "Tom" },
      mine: true,
      private: false,
      createdAt: deps.now(),
    });
    const keys = storage.keys();
    expect(keys).toHaveLength(2);
    for (const k of keys) expect(k.startsWith(`trips/${TRIP_ID}/photos/${input.id}/`)).toBe(true);
    const row = await repo.find(input.id);
    expect(row).toMatchObject({ uploadedBy: tom, size: 4096 });
    expect(keys).toEqual([row?.storageKey, row?.thumbKey].sort());

    const image = await getPhotoFile(deps, tom, TRIP_ID, input.id, "image");
    expect(await bytesOf(image.body)).toEqual(new Uint8Array(files(7).image));
    const thumb = await getPhotoFile(deps, tom, TRIP_ID, input.id, "thumb");
    expect(await bytesOf(thumb.body)).toEqual(new Uint8Array(files(7).thumb));
  });

  it("guarda cómo se colocó (placedBy) sin devolverlo; sin él, nada (cuenta como a mano)", async () => {
    const { deps, tom, repo } = setupMedios();
    const gps = photoInput({ placedBy: "gps" });
    const photo = await uploadPhoto(deps, tom, TRIP_ID, gps, files());
    expect(photo).not.toHaveProperty("placedBy");
    expect(JSON.stringify(photo)).not.toMatch(/lat|lng|gps/);
    expect((await repo.find(gps.id))?.placedBy).toBe("gps");
    const plain = photoInput();
    await uploadPhoto(deps, tom, TRIP_ID, plain, files());
    expect((await repo.find(plain.id))?.placedBy ?? null).toBeNull();
  });

  it("sin fecha, día ni parada también vale", async () => {
    const { deps, sol } = setupMedios();
    const input = photoInput({ takenAt: null, dayNumber: null, stopId: null });
    const photo = await uploadPhoto(deps, sol, TRIP_ID, input, files());
    expect(photo).toMatchObject({ takenAt: null, dayNumber: null, stopId: null });
  });

  it("viewer: 403; quien no es del viaje: 404; y sin leer los ficheros", async () => {
    const { deps, vera, zed, storage } = setupMedios();
    const source = vi.fn(() => Promise.resolve(files()));
    const forbidden = await rejects(uploadPhoto(deps, vera, TRIP_ID, photoInput(), source));
    expect([code(forbidden), status(forbidden)]).toEqual(["FORBIDDEN", 403]);
    const missing = await rejects(uploadPhoto(deps, zed, TRIP_ID, photoInput(), source));
    expect([code(missing), status(missing)]).toEqual(["NOT_FOUND", 404]);
    expect(source).not.toHaveBeenCalled();
    expect(storage.keys()).toEqual([]);
  });

  it("una foto o una miniatura con Exif, XMP o IPTC, o que no se puede recorrer, da 422 PHOTO_HAS_METADATA y no guarda nada", async () => {
    const { deps, tom, storage, repo } = setupMedios();
    const unreadable = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01, 0xff, 0xda]).buffer;
    const buffer = (bytes: Uint8Array) => bytes.slice().buffer;
    const cases = [
      { image: exifJpeg(), thumb: jpegOf(64) },
      { image: jpegOf(64), thumb: exifJpeg() },
      { image: unreadable, thumb: jpegOf(64) },
      { image: buffer(jpegIos()), thumb: jpegOf(64) },
      { image: buffer(jpegXmp()), thumb: jpegOf(64) },
      { image: jpegOf(64), thumb: buffer(jpegXmp()) },
      { image: buffer(jpegIptc()), thumb: jpegOf(64) },
      { image: jpegOf(64), thumb: buffer(jpegIptc()) },
    ];
    for (const f of cases) {
      const input = photoInput();
      const error = await rejects(uploadPhoto(deps, tom, TRIP_ID, input, f));
      expect([code(error), status(error)]).toEqual(["PHOTO_HAS_METADATA", 422]);
      expect(await repo.find(input.id)).toBeNull();
    }
    expect(storage.keys()).toEqual([]);
  });

  it("la foto de iOS sin metadatos (JFIF y perfil ICC) se guarda", async () => {
    const { deps, tom } = setupMedios();
    const clean = jpegIosStripped().slice().buffer;
    const photo = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), {
      image: clean,
      thumb: clean,
    });
    expect(photo.mine).toBe(true);
  });

  it("takenAt con forma buena pero fecha que no existe: 400 INVALID_REQUEST", async () => {
    const { deps, tom } = setupMedios();
    for (const takenAt of ["2026-13-45T10:30", "2027-02-29T10:00", "2027-04-31T08:00"]) {
      const error = await rejects(
        uploadPhoto(deps, tom, TRIP_ID, photoInput({ takenAt }), files()),
      );
      expect([code(error), status(error)]).toEqual(["INVALID_REQUEST", 400]);
    }
    await uploadPhoto(deps, tom, TRIP_ID, photoInput({ takenAt: "2028-02-29T23:59" }), files());
  });

  it("un día fuera del viaje o una parada de otro viaje: 400 INVALID_REQUEST", async () => {
    const { deps, tom, storage } = setupMedios();
    for (const bad of [{ dayNumber: 9 }, { stopId: OTHER_STOP_ID }]) {
      const error = await rejects(uploadPhoto(deps, tom, TRIP_ID, photoInput(bad), files()));
      expect([code(error), status(error)]).toEqual(["INVALID_REQUEST", 400]);
    }
    expect(storage.keys()).toEqual([]);
    await uploadPhoto(deps, tom, TRIP_ID, photoInput({ dayNumber: 8 }), files());
  });

  it(`la foto ${String(TRIP_MAX_PHOTOS + 1)} del viaje da 422 TOO_MANY_PHOTOS y no guarda nada`, async () => {
    const { deps, tom, repo, storage } = setupMedios();
    for (let i = 0; i < TRIP_MAX_PHOTOS; i += 1) {
      await repo.insert({
        id: newPhotoId(),
        tripId: TRIP_ID,
        uploadedBy: tom,
        dayNumber: null,
        stopId: null,
        memoryId: null,
        takenAt: null,
        storageKey: `k${String(i)}`,
        thumbKey: `k${String(i)}-thumb`,
        width: 1,
        height: 1,
        size: 1,
        createdAt: deps.now(),
      });
    }
    const input = photoInput();
    const error = await rejects(uploadPhoto(deps, tom, TRIP_ID, input, files()));
    expect([code(error), status(error)]).toEqual(["TOO_MANY_PHOTOS", 422]);
    expect(await repo.find(input.id)).toBeNull();
    expect(storage.keys()).toEqual([]);
  });

  it("mismo id, mismo autor y mismo contenido: devuelve la misma foto y no guarda otra", async () => {
    const { deps, tom, storage } = setupMedios();
    const input = photoInput();
    const first = await uploadPhoto(deps, tom, TRIP_ID, input, files(3));
    const again = await uploadPhoto(deps, tom, TRIP_ID, input, files(3));
    expect(again).toEqual(first);
    expect(storage.keys()).toHaveLength(2);
  });

  it("mismo id con otros bytes, otro autor, otra colocación u otro viaje: 409 ID_CONFLICT", async () => {
    const { deps, tom, ana, zed, storage } = setupMedios();
    const input = photoInput();
    await uploadPhoto(deps, tom, TRIP_ID, input, files(3));
    const attempts = [
      uploadPhoto(deps, tom, TRIP_ID, input, files(4)),
      uploadPhoto(deps, tom, TRIP_ID, input, { ...files(3), thumb: jpegOf(512, 9) }),
      uploadPhoto(deps, ana, TRIP_ID, input, files(3)),
      uploadPhoto(deps, tom, TRIP_ID, { ...input, dayNumber: 3 }, files(3)),
      uploadPhoto(deps, zed, OTHER_TRIP_ID, { ...input, dayNumber: 1, stopId: null }, files(3)),
    ];
    for (const attempt of attempts) {
      const error = await rejects(attempt);
      expect([code(error), status(error)]).toEqual(["ID_CONFLICT", 409]);
    }
    expect(storage.keys()).toHaveLength(2);
  });

  it("el mismo id subido dos veces a la vez con otros bytes: uno gana, el otro 409, y la fila describe lo guardado", async () => {
    const { deps, tom, repo, storage } = setupMedios();
    const insert = vi.spyOn(repo, "insert");
    const input = photoInput();
    const results = await Promise.allSettled([
      uploadPhoto(deps, tom, TRIP_ID, input, files(1)),
      uploadPhoto(deps, tom, TRIP_ID, input, files(2)),
    ]);
    // Las dos pasaron la comprobación previa: la carrera la resuelve el insert.
    expect(insert).toHaveBeenCalledTimes(2);
    const won = results.findIndex((r) => r.status === "fulfilled");
    const lost = results.find((r) => r.status === "rejected");
    expect(won).toBeGreaterThanOrEqual(0);
    expect(code(lost?.reason)).toBe("ID_CONFLICT");
    expect(storage.keys()).toHaveLength(2);
    const row = await repo.find(input.id);
    expect(storage.keys()).toEqual([row?.storageKey, row?.thumbKey].sort());
    const image = await getPhotoFile(deps, tom, TRIP_ID, input.id, "image");
    expect(await bytesOf(image.body)).toEqual(new Uint8Array(files(won + 1).image));
  });

  it("el mismo id y los mismos bytes dos veces a la vez: los dos 201 con la misma foto", async () => {
    const { deps, tom, storage } = setupMedios();
    const input = photoInput();
    const [a, b] = await Promise.all([
      uploadPhoto(deps, tom, TRIP_ID, input, files(5)),
      uploadPhoto(deps, tom, TRIP_ID, input, files(5)),
    ]);
    expect(b).toEqual(a);
    expect(storage.keys()).toHaveLength(2);
  });

  it("quien pierde la carrera responde aunque no pueda borrar lo que subió (R2 falla)", async () => {
    const { deps, tom, storage } = setupMedios();
    vi.spyOn(storage, "delete").mockRejectedValue(new Error("R2 no responde"));
    const input = photoInput();
    const [a, b] = await Promise.all([
      uploadPhoto(deps, tom, TRIP_ID, input, files(5)),
      uploadPhoto(deps, tom, TRIP_ID, input, files(5)),
    ]);
    expect(b).toEqual(a);
  });

  it("si la transacción falla, borra lo subido", async () => {
    const { deps, tom, repo, storage } = setupMedios();
    vi.spyOn(repo, "insert").mockRejectedValueOnce(new Error("se cayó la base"));
    await expect(uploadPhoto(deps, tom, TRIP_ID, photoInput(), files())).rejects.toThrow(
      "se cayó la base",
    );
    expect(storage.keys()).toEqual([]);
  });
});

describe("listPhotos", () => {
  it("pagina con limit y nextCursor; las sin takenAt van al final", async () => {
    const { deps, ana, tom } = setupMedios();
    const noDate = await uploadPhoto(deps, tom, TRIP_ID, photoInput({ takenAt: null }), files());
    const late = await uploadPhoto(
      deps,
      ana,
      TRIP_ID,
      photoInput({ takenAt: "2027-03-12T08:00" }),
      files(),
    );
    const early = await uploadPhoto(
      deps,
      tom,
      TRIP_ID,
      photoInput({ takenAt: "2027-03-10T20:30" }),
      files(),
    );
    const first = await listPhotos(deps, ana, TRIP_ID, { limit: 2 });
    expect(first.photos.map((p) => p.id)).toEqual([early.id, late.id]);
    expect(first.photos.map((p) => [p.uploadedBy?.name, p.mine])).toEqual([
      ["Tom", false],
      ["Ana", true],
    ]);
    expect(first.nextCursor).not.toBeNull();
    const second = await listPhotos(deps, ana, TRIP_ID, {
      limit: 2,
      cursor: first.nextCursor ?? "",
    });
    expect(second.photos.map((p) => p.id)).toEqual([noDate.id]);
    expect(second.nextCursor).toBeNull();
  });

  it("un cursor que no es nuestro: 400; quien no es del viaje: 404", async () => {
    const { deps, ana, zed } = setupMedios();
    for (const cursor of ["basura", btoa(JSON.stringify(["x", "y"]))]) {
      const error = await rejects(listPhotos(deps, ana, TRIP_ID, { limit: 2, cursor }));
      expect([code(error), status(error)]).toEqual(["INVALID_REQUEST", 400]);
    }
    const error = await rejects(listPhotos(deps, zed, TRIP_ID, { limit: 2 }));
    expect(status(error)).toBe(404);
  });
});

describe("updatePhoto", () => {
  it("la recoloca quien la subió o el organizador; otro viajero, 403", async () => {
    const { deps, ana, tom, members } = setupMedios();
    const traveler2 = members.add(TRIP_ID, "Lía", "traveler");
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    const moved = await updatePhoto(deps, tom, TRIP_ID, p.id, { dayNumber: 3, stopId: null });
    expect(moved).toMatchObject({ dayNumber: 3, stopId: null });
    const back = await updatePhoto(deps, ana, TRIP_ID, p.id, { dayNumber: null, stopId: STOP_ID });
    expect(back).toMatchObject({ dayNumber: null, stopId: STOP_ID, mine: false });
    const error = await rejects(
      updatePhoto(deps, traveler2, TRIP_ID, p.id, { dayNumber: 1, stopId: null }),
    );
    expect([code(error), status(error)]).toEqual(["FORBIDDEN", 403]);
  });

  it("moverla de parada a mano la deja «a mano» (placedBy manual); cambiar solo el día, no", async () => {
    const { deps, tom, repo } = setupMedios();
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput({ placedBy: "gps" }), files());
    await updatePhoto(deps, tom, TRIP_ID, p.id, { dayNumber: 3, stopId: STOP_ID });
    expect((await repo.find(p.id))?.placedBy).toBe("gps");
    await updatePhoto(deps, tom, TRIP_ID, p.id, { dayNumber: 3, stopId: null });
    expect((await repo.find(p.id))?.placedBy).toBe("manual");
    // Devolverla a su parada no recupera el GPS: ya no se sabe dónde se hizo.
    const back = await updatePhoto(deps, tom, TRIP_ID, p.id, { dayNumber: 2, stopId: STOP_ID });
    expect(back).not.toHaveProperty("placedBy");
    expect((await repo.find(p.id))?.placedBy).toBe("manual");
  });

  it("una parada de otro viaje o un día fuera del viaje: 400", async () => {
    const { deps, tom } = setupMedios();
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    for (const placement of [
      { dayNumber: 2, stopId: OTHER_STOP_ID },
      { dayNumber: 9, stopId: null },
    ]) {
      const error = await rejects(updatePhoto(deps, tom, TRIP_ID, p.id, placement));
      expect([code(error), status(error)]).toEqual(["INVALID_REQUEST", 400]);
    }
  });

  it("una foto de otro viaje: 404", async () => {
    const { deps, tom, zed } = setupMedios();
    const p = await uploadPhoto(
      deps,
      zed,
      OTHER_TRIP_ID,
      photoInput({ dayNumber: 1, stopId: null }),
      files(),
    );
    const error = await rejects(
      updatePhoto(deps, tom, TRIP_ID, p.id, { dayNumber: 1, stopId: null }),
    );
    expect(status(error)).toBe(404);
  });
});

describe("deletePhoto", () => {
  it("una foto ajena: 403 a un viajero; el organizador la borra con sus ficheros", async () => {
    const { deps, ana, tom, sol, storage, repo } = setupMedios();
    const p = await uploadPhoto(deps, sol, TRIP_ID, photoInput(), files());
    const error = await rejects(deletePhoto(deps, tom, TRIP_ID, p.id));
    expect([code(error), status(error)]).toEqual(["FORBIDDEN", 403]);
    await deletePhoto(deps, ana, TRIP_ID, p.id);
    expect(await repo.find(p.id)).toBeNull();
    expect(storage.keys()).toEqual([]);
  });

  it("quien la subió la borra aunque ya solo vea", async () => {
    const { deps, members, repo } = setupMedios();
    const lia = members.add(TRIP_ID, "Lía", "traveler");
    const p = await uploadPhoto(deps, lia, TRIP_ID, photoInput(), files());
    members.setRole(TRIP_ID, lia, "viewer");
    await deletePhoto(deps, lia, TRIP_ID, p.id);
    expect(await repo.find(p.id)).toBeNull();
  });
});

describe("getPhotoFile", () => {
  it("quien no es del viaje o una foto de otro viaje: 404", async () => {
    const { deps, tom, zed } = setupMedios();
    const p = await uploadPhoto(deps, tom, TRIP_ID, photoInput(), files());
    expect(status(await rejects(getPhotoFile(deps, zed, TRIP_ID, p.id, "image")))).toBe(404);
    expect(status(await rejects(getPhotoFile(deps, zed, OTHER_TRIP_ID, p.id, "thumb")))).toBe(404);
  });
});
