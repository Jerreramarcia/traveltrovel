import { File } from "expo-file-system";
import { diskFiles, resetDisk } from "../../../lib/offlineTesting";
import { accountSignedOut } from "../../sinconexion";
import { PHOTO_A, STOP_FUSHIMI, TRIP_ID } from "../testing";
import {
  cancelAll,
  enqueueUploads,
  forgetUploadsMemory,
  inScope,
  listUploads,
  moveMemoryUploads,
  finishUpload,
  type NewUpload,
  type UploadScope,
  removeUpload,
  retryUpload,
  updateUpload,
  uploadsKey,
} from "./uploadQueue";
import { photoUpload } from "./testing";

// La cola de subidas de una cuenta: se guarda en el móvil con una copia de cada fichero en la
// carpeta de la app, y sobrevive a cerrar la app.

type FakeKv = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  clear(): Promise<void>;
};
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const ME = "5b0f2a0e-0000-4000-8000-000000000001";
const OTHER_TRIP = "0190a000-0000-7000-8000-000000000002";
const PHOTO_B = "0190a000-0000-7000-8000-0000000000f2";
const PHOTO_C = "0190a000-0000-7000-8000-0000000000f3";
const UPLOADS = `file:///document/uploads/${ME}`;

/** Un fichero que existe en el disco falso (lo que deja la galería o el reductor). */
function source(name: string): string {
  const file = new File(`file:///cache/${name}`);
  file.create();
  return file.uri;
}

const photo = (id: string, tripId = TRIP_ID): NewUpload => ({
  target: {
    kind: "tripPhoto",
    tripId,
    photoId: id,
    dayNumber: 2,
    stopId: STOP_FUSHIMI,
    memoryId: null,
    takenAt: "2030-10-15T09:30",
    width: 2048,
    height: 1536,
  },
  file: source(`${id}.jpg`),
  thumb: source(`${id}-thumb.jpg`),
});

const copies = () => diskFiles().filter((uri) => uri.startsWith(`${UPLOADS}/`));

beforeEach(async () => {
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
});

describe("enqueueUploads", () => {
  it("copia cada fichero a la carpeta de la cuenta antes de guardar la entrada", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A)]);
    const [entry] = await listUploads(ME);
    expect(entry).toMatchObject({
      id: PHOTO_A,
      status: "queued",
      progress: 0,
      failures: 0,
      fileUri: `${UPLOADS}/${PHOTO_A}.jpg`,
      thumbUri: `${UPLOADS}/${PHOTO_A}-thumb.jpg`,
    });
    expect(copies()).toEqual([`${UPLOADS}/${PHOTO_A}-thumb.jpg`, `${UPLOADS}/${PHOTO_A}.jpg`]);
    expect(await kv().getItem(uploadsKey(ME))).toContain(PHOTO_A);
  });

  it("si un fichero ya no está, no guarda nada del lote y lo dice", async () => {
    const missing: NewUpload = { ...photo(PHOTO_B), file: "file:///cache/borrada.jpg" };
    await expect(enqueueUploads(ME, [photo(PHOTO_A), missing])).rejects.toThrow();
    expect(await listUploads(ME)).toEqual([]);
    expect(copies()).toEqual([]);
  });

  it("encolar otra vez el mismo id no lo duplica", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A)]);
    await enqueueUploads(ME, [photo(PHOTO_A)]);
    expect((await listUploads(ME)).map((entry) => entry.id)).toEqual([PHOTO_A]);
  });
});

describe("al volver a abrir la app", () => {
  it("lo que se subía vuelve a la cola con su id, y lo ya subido no se enseña", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A), photo(PHOTO_B)]);
    await updateUpload(ME, PHOTO_A, { status: "done", progress: 1 });
    await updateUpload(ME, PHOTO_B, { status: "uploading", progress: 0.4 });
    forgetUploadsMemory();
    expect(await listUploads(ME)).toEqual([
      expect.objectContaining({ id: PHOTO_B, status: "queued", progress: 0 }),
    ]);
  });
});

describe("retryUpload, removeUpload y cancelAll", () => {
  it("retryUpload devuelve una fallida a la cola, sin su error ni sus fallos", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A)]);
    await updateUpload(ME, PHOTO_A, { status: "failed", error: "Pesa demasiado", failures: 5 });
    await retryUpload(ME, PHOTO_A);
    const [entry] = await listUploads(ME);
    expect(entry).toMatchObject({ status: "queued", failures: 0 });
    expect(entry?.error).toBeUndefined();
  });

  it("removeUpload la quita y borra su copia", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A), photo(PHOTO_B)]);
    await removeUpload(ME, PHOTO_A);
    expect((await listUploads(ME)).map((entry) => entry.id)).toEqual([PHOTO_B]);
    expect(copies()).toEqual([`${UPLOADS}/${PHOTO_B}-thumb.jpg`, `${UPLOADS}/${PHOTO_B}.jpg`]);
  });

  it("quitar un recuerdo quita también sus medios, que ya no tendrían dónde ir", async () => {
    const memoryId = "0190a000-0000-7000-8000-0000000000e1";
    const own = photo(PHOTO_A);
    await enqueueUploads(ME, [
      {
        target: {
          kind: "memory",
          tripId: TRIP_ID,
          memoryId,
          input: { note: null, dayNumber: 2, stopId: null, visibility: "group" },
        },
        file: null,
        thumb: null,
      },
      { ...own, target: { ...own.target, memoryId } as NewUpload["target"] },
      photo(PHOTO_B),
    ]);
    await removeUpload(ME, memoryId);
    expect((await listUploads(ME)).map((entry) => entry.id)).toEqual([PHOTO_B]);
  });

  it("cancelAll quita las de ese viaje y deja las demás", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A), photo(PHOTO_B), photo(PHOTO_C, OTHER_TRIP)]);
    await cancelAll(ME, TRIP_ID);
    expect((await listUploads(ME)).map((entry) => entry.id)).toEqual([PHOTO_C]);
    expect(copies()).toEqual([`${UPLOADS}/${PHOTO_C}-thumb.jpg`, `${UPLOADS}/${PHOTO_C}.jpg`]);
  });
});

describe("al cerrar sesión", () => {
  it("si caduca la cola espera; si la persona cierra sesión se borran la cola y la carpeta", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A)]);
    await accountSignedOut(ME, "expired");
    forgetUploadsMemory();
    expect(await listUploads(ME)).toHaveLength(1);
    await accountSignedOut(ME, "signOut");
    expect(await kv().getItem(uploadsKey(ME))).toBeNull();
    expect(await listUploads(ME)).toEqual([]);
    expect(copies()).toEqual([]);
  });
});

describe("las hechas", () => {
  const thumbs = () => copies().filter((uri) => uri.endsWith("-thumb.jpg"));
  const ids = async () => (await listUploads(ME)).map((entry) => entry.id);

  it("conservan su miniatura mientras siguen en la cola", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A)]);
    await finishUpload(ME, PHOTO_A);
    const [entry] = await listUploads(ME);
    expect(entry).toMatchObject({
      status: "done",
      fileUri: null,
      thumbUri: `${UPLOADS}/${PHOTO_A}-thumb.jpg`,
    });
    expect(copies()).toEqual([`${UPLOADS}/${PHOTO_A}-thumb.jpg`]);
  });

  it("se sueltan, con su miniatura, al encolar otra tanda del mismo viaje ya vacío", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A), photo(PHOTO_B, OTHER_TRIP)]);
    await finishUpload(ME, PHOTO_A);
    await finishUpload(ME, PHOTO_B);
    await enqueueUploads(ME, [photo(PHOTO_C)]);
    // La del otro viaje sigue.
    expect(await ids()).toEqual([PHOTO_B, PHOTO_C]);
    expect(thumbs()).toEqual([
      `${UPLOADS}/${PHOTO_B}-thumb.jpg`,
      `${UPLOADS}/${PHOTO_C}-thumb.jpg`,
    ]);
  });

  it("se quedan si en su viaje aún hay algo sin terminar", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A), photo(PHOTO_B)]);
    await finishUpload(ME, PHOTO_A);
    await enqueueUploads(ME, [photo(PHOTO_C)]);
    expect(await ids()).toEqual([PHOTO_A, PHOTO_B, PHOTO_C]);
  });

  it("al volver a abrir la app se van con su miniatura", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A)]);
    await finishUpload(ME, PHOTO_A);
    forgetUploadsMemory();
    expect(await ids()).toEqual([]);
    expect(copies()).toEqual([]);
  });

  it("«Quitar» y «Cancelar todo» borran su miniatura", async () => {
    await enqueueUploads(ME, [photo(PHOTO_A), photo(PHOTO_B)]);
    await finishUpload(ME, PHOTO_A);
    await finishUpload(ME, PHOTO_B);
    await removeUpload(ME, PHOTO_A);
    expect(thumbs()).toEqual([`${UPLOADS}/${PHOTO_B}-thumb.jpg`]);
    await cancelAll(ME, TRIP_ID);
    expect(copies()).toEqual([]);
  });
});

describe("lo añadido al publicar un plan", () => {
  it("cuenta entre las subidas del viaje y entre las del borrador", async () => {
    const upload = photoUpload("p1");
    if (upload.target.kind === "tripPhoto") upload.target.planId = "plan-1";
    await enqueueUploads(ME, [upload]);
    const [entry] = await listUploads(ME);
    if (entry === undefined) throw new Error("sin subida");
    expect(inScope(entry, { planId: "plan-1" })).toBe(true);
    expect(inScope(entry, { planId: "otro" })).toBe(false);
    expect(inScope(entry, { tripId: TRIP_ID })).toBe(true);
  });
});

describe("hechas de un plan sin responder", () => {
  const forPlan = (id: string) => {
    const upload = photoUpload(id);
    if (upload.target.kind === "tripPhoto") upload.target.planId = "plan-1";
    return upload;
  };
  const ids = async () => (await listUploads(ME)).map((entry) => entry.id);
  const scoped = async (scope: UploadScope) =>
    (await listUploads(ME)).filter((entry) => inScope(entry, scope)).map((entry) => entry.id);

  it("se quedan al volver a abrir la app, con su miniatura, y ya no cuentan en el viaje", async () => {
    await enqueueUploads(ME, [forPlan("p1")]);
    await finishUpload(ME, "p1");
    forgetUploadsMemory();
    expect(await ids()).toEqual(["p1"]);
    expect(copies()).toEqual([`${UPLOADS}/p1-thumb.jpg`]);
    expect(await scoped({ planId: "plan-1" })).toEqual(["p1"]);
    expect(await scoped({ tripId: TRIP_ID })).toEqual([]);
  });

  it("se quedan al encolar otra tanda del mismo viaje y «Cancelar todo» no se las lleva", async () => {
    await enqueueUploads(ME, [forPlan("p1")]);
    await finishUpload(ME, "p1");
    await enqueueUploads(ME, [photoUpload("p2")]);
    expect(await ids()).toEqual(["p1", "p2"]);
    expect(await scoped({ tripId: TRIP_ID })).toEqual(["p2"]);
    await cancelAll(ME, TRIP_ID);
    expect(await ids()).toEqual(["p1"]);
  });

  it("«Cancelar todo» no se lleva la recién hecha, aún sin responder", async () => {
    await enqueueUploads(ME, [forPlan("p1")]);
    await finishUpload(ME, "p1");
    await cancelAll(ME, TRIP_ID);
    expect(await ids()).toEqual(["p1"]);
    expect(copies()).toEqual([`${UPLOADS}/p1-thumb.jpg`]);
  });

  it("se van al quitarlas", async () => {
    await enqueueUploads(ME, [forPlan("p1")]);
    await finishUpload(ME, "p1");
    await removeUpload(ME, "p1");
    expect(await ids()).toEqual([]);
    expect(copies()).toEqual([]);
  });
});

describe("moveMemoryUploads", () => {
  const memoryId = "0190a000-0000-7000-8000-0000000000e1";
  const of = (id: string): NewUpload => {
    const item = photo(id);
    return { ...item, target: { ...item.target, memoryId } as NewUpload["target"] };
  };
  const to = { dayNumber: 1, stopId: null };

  it("cambia el sitio de lo pendiente de ese recuerdo y recuerda con cuál se encoló", async () => {
    await enqueueUploads(ME, [of(PHOTO_A), of(PHOTO_B), photo(PHOTO_C)]);
    await finishUpload(ME, PHOTO_B);
    expect(await moveMemoryUploads(ME, memoryId, to)).toEqual([{ kind: "photo", id: PHOTO_B }]);
    await moveMemoryUploads(ME, memoryId, { dayNumber: 3, stopId: null });
    forgetUploadsMemory();
    const [moved, other] = await listUploads(ME); // la hecha no sobrevive a reabrir
    expect(moved?.target).toMatchObject({ dayNumber: 3, stopId: null });
    expect(moved?.from).toEqual({ dayNumber: 2, stopId: STOP_FUSHIMI });
    expect(other?.target).toMatchObject({ dayNumber: 2, stopId: STOP_FUSHIMI });
    expect(other?.from).toBeUndefined();
  });
});
