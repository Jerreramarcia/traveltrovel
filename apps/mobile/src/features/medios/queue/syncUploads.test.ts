import { QueryClient } from "@tanstack/react-query";
import { File } from "expo-file-system";
import { resetDisk, diskFiles } from "../../../lib/offlineTesting";
import { sessionStore } from "../../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../../lib/testing";
import { putFile } from "../../../lib/uploadFile";
import { photoFixture, STOP_FUSHIMI, TRIP_ID, videoFixture } from "../testing";
import { photosKey, videosKey } from "../usePhotos";
import {
  cancelUploadsResume,
  MAX_UPLOAD_FAILURES,
  startUploadsSync,
  syncUploads,
} from "./syncUploads";
import {
  enqueueUploads,
  forgetUploadsMemory,
  listUploads,
  type NewUpload,
  uploadsKey,
  waitingUntil,
} from "./uploadQueue";

// Enviar la cola de subidas: en orden, de una en una, el recuerdo antes que sus medios. Lo que el
// servidor no acepta queda fallado con su motivo y no frena a las demás; nunca se duplica nada,
// porque cada subida lleva su id del móvil.

jest.mock("../../../lib/api");
jest.mock("../../../lib/uploadFile");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);

type FakeKv = { setItem(key: string, value: string): Promise<void>; clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const session = sessionFixture();
const ME = session.user.id;
const base = `/v1/viajes/${TRIP_ID}`;
const PLAN = "0190a000-0000-7000-8000-0000000000b1";
const MEMORY = "0190a000-0000-7000-8000-0000000000e1";
const P1 = "0190a000-0000-7000-8000-0000000000f1";
const P2 = "0190a000-0000-7000-8000-0000000000f2";
const P3 = "0190a000-0000-7000-8000-0000000000f3";
const VIDEO = "0190a000-0000-7000-8000-0000000000a1";
const DRAFT_PHOTO = "0190a000-0000-7000-8000-0000000000d1";
const UPLOADS = `file:///document/uploads/${ME}`;
const put = jest.mocked(putFile);

function source(name: string): string {
  const file = new File(`file:///cache/${name}`);
  file.create();
  return file.uri;
}

const photo = (id: string, memoryId: string | null = null): NewUpload => ({
  target: {
    kind: "tripPhoto",
    tripId: TRIP_ID,
    photoId: id,
    dayNumber: 2,
    stopId: STOP_FUSHIMI,
    memoryId,
    takenAt: "2030-10-15T09:30",
    width: 2048,
    height: 1536,
  },
  file: source(`${id}.jpg`),
  thumb: source(`${id}-thumb.jpg`),
});

const memory: NewUpload = {
  target: {
    kind: "memory",
    tripId: TRIP_ID,
    memoryId: MEMORY,
    input: { note: "Cena en Gion", dayNumber: 2, stopId: STOP_FUSHIMI, visibility: "group" },
  },
  file: null,
  thumb: null,
};

const video = (): NewUpload => ({
  target: {
    kind: "tripVideo",
    tripId: TRIP_ID,
    videoId: VIDEO,
    dayNumber: 2,
    stopId: null,
    memoryId: null,
    durationSeconds: 12,
    width: 1280,
    height: 720,
    posterUri: source("portada.jpg"),
  },
  file: source("v.mov"),
  thumb: null,
});

/** El `id` de una subida `multipart/form-data`. */
const idIn = (body: unknown) => /name="id"\r\n\r\n([^\r]+)/.exec(String(body))?.[1];
const photoIds = (calls: { key: string; body: unknown }[]) =>
  calls.filter((call) => call.key === `POST ${base}/fotos`).map((call) => idIn(call.body));
const noNetwork = () => {
  throw new TypeError("Network request failed");
};
const statuses = async () =>
  (await listUploads(ME)).map((entry) => [entry.id, entry.status, entry.error]);

beforeEach(async () => {
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
  put.mockReset();
  await sessionStore.save(session);
});

describe("syncUploads", () => {
  it("sube primero el recuerdo y después sus fotos, todas hechas y sin sus copias", async () => {
    // Las fotos se encolan antes que su recuerdo: aun así, el recuerdo va primero.
    await enqueueUploads(ME, [photo(P1, MEMORY), photo(P2, MEMORY)]);
    await enqueueUploads(ME, [memory]);
    const calls = installFakeApi({
      [`POST ${base}/recuerdos`]: () => reply(201, {}),
      [`POST ${base}/fotos`]: () => reply(201, photoFixture()),
    });
    const queryClient = new QueryClient();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    await syncUploads(ME, { queryClient });
    expect(calls.map((call) => call.key)).toEqual([
      `POST ${base}/recuerdos`,
      `POST ${base}/fotos`,
      `POST ${base}/fotos`,
    ]);
    expect(calls[0]?.body).toEqual({
      id: MEMORY,
      note: "Cena en Gion",
      dayNumber: 2,
      stopId: STOP_FUSHIMI,
      visibility: "group",
    });
    expect(photoIds(calls)).toEqual([P1, P2]);
    expect(String(calls[1]?.body)).toContain(`name="memoryId"\r\n\r\n${MEMORY}`);
    expect(await statuses()).toEqual([
      [P1, "done", undefined],
      [P2, "done", undefined],
      [MEMORY, "done", undefined],
    ]);
    expect(diskFiles().filter((uri) => uri.startsWith(UPLOADS))).toEqual([]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: photosKey(TRIP_ID) });
  });

  it("sin red para y deja lo que falta en la cola, sin contarlo como fallo", async () => {
    await enqueueUploads(ME, [photo(P1), photo(P2), photo(P3)]);
    let sent = 0;
    const calls = installFakeApi({
      [`POST ${base}/fotos`]: () => {
        sent += 1;
        return sent === 2 ? noNetwork() : reply(201, photoFixture());
      },
    });
    await syncUploads(ME);
    expect(photoIds(calls)).toEqual([P1, P2]);
    expect(await statuses()).toEqual([
      [P1, "done", undefined],
      [P2, "queued", undefined],
      [P3, "queued", undefined],
    ]);
    expect((await listUploads(ME))[1]?.failures).toBe(0);
  });

  it("una subida que se cortó al cerrar la app se reenvía con el mismo id", async () => {
    const file = new File(`${UPLOADS}/${P1}.jpg`);
    file.create();
    new File(`${UPLOADS}/${P1}-thumb.jpg`).create();
    const stored = {
      entries: [
        {
          id: P1,
          target: photo(P1).target,
          fileUri: file.uri,
          thumbUri: `${UPLOADS}/${P1}-thumb.jpg`,
          status: "uploading",
          progress: 0.5,
          failures: 0,
          queuedAt: "2030-10-15T10:00:00.000Z",
        },
      ],
      waitUntil: null,
    };
    await kv().setItem(uploadsKey(ME), JSON.stringify(stored));
    const calls = installFakeApi({ [`POST ${base}/fotos`]: () => reply(200, photoFixture()) });
    await syncUploads(ME);
    expect(photoIds(calls)).toEqual([P1]);
    expect(await statuses()).toEqual([[P1, "done", undefined]]);
  });

  it("un 413 deja la foto fallada con su motivo y la siguiente sigue", async () => {
    await enqueueUploads(ME, [photo(P1), photo(P2)]);
    let sent = 0;
    installFakeApi({
      [`POST ${base}/fotos`]: () => {
        sent += 1;
        return sent === 1
          ? reply(413, { error: { code: "FILE_TOO_LARGE", message: "" } })
          : reply(201, photoFixture());
      },
    });
    await syncUploads(ME);
    expect(await statuses()).toEqual([
      [P1, "failed", "Pesa demasiado para subirla."],
      [P2, "done", undefined],
    ]);
  });

  it("si su copia ya no está, falla con su motivo y las demás siguen", async () => {
    await enqueueUploads(ME, [photo(P1), photo(P2)]);
    new File(`${UPLOADS}/${P1}.jpg`).delete();
    const calls = installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
    await syncUploads(ME);
    expect(photoIds(calls)).toEqual([P2]);
    expect(await statuses()).toEqual([
      [P1, "failed", "El archivo ya no está en el móvil"],
      [P2, "done", undefined],
    ]);
  });

  it("un 409 ID_CONFLICT que no es un reintento falla con «Ya existe otra con ese id»", async () => {
    await enqueueUploads(ME, [memory]);
    installFakeApi({
      [`POST ${base}/recuerdos`]: () => reply(409, { error: { code: "ID_CONFLICT", message: "" } }),
    });
    await syncUploads(ME);
    expect(await statuses()).toEqual([[MEMORY, "failed", "Ya existe otra con ese id"]]);
  });

  it(`con ${String(MAX_UPLOAD_FAILURES)} fallos del servidor seguidos, falla y deja pasar a las demás`, async () => {
    await enqueueUploads(ME, [photo(P1), photo(P2)]);
    installFakeApi({ [`POST ${base}/fotos`]: () => reply(503) });
    for (let run = 1; run < MAX_UPLOAD_FAILURES; run += 1) {
      await syncUploads(ME);
      expect(await statuses()).toEqual([
        [P1, "queued", undefined],
        [P2, "queued", undefined],
      ]);
    }
    await syncUploads(ME);
    const [first] = await listUploads(ME);
    expect(first).toMatchObject({ status: "failed", failures: MAX_UPLOAD_FAILURES });
  });

  it("un vídeo va en dos pasos con su id, y el fichero sale de su copia", async () => {
    await enqueueUploads(ME, [video()]);
    const calls = installFakeApi({
      [`POST ${base}/videos`]: () => reply(201, videoFixture({ id: VIDEO, ready: false })),
    });
    put.mockResolvedValue({ ok: true, data: null });
    const queryClient = new QueryClient();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    await syncUploads(ME, { queryClient });
    expect(idIn(calls[0]?.body)).toBe(VIDEO);
    expect(put).toHaveBeenCalledWith(
      `${base}/videos/${VIDEO}/video`,
      `${UPLOADS}/${VIDEO}.mov`,
      "video/quicktime",
      expect.any(Number),
      expect.any(Function),
    );
    expect(await statuses()).toEqual([[VIDEO, "done", undefined]]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: videosKey(TRIP_ID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: photosKey(TRIP_ID) });
  });

  it("un vídeo que ya llegó entero (el servidor lo devuelve listo) no se vuelve a mandar", async () => {
    await enqueueUploads(ME, [video()]);
    installFakeApi({
      [`POST ${base}/videos`]: () => reply(200, videoFixture({ id: VIDEO, ready: true })),
    });
    await syncUploads(ME);
    expect(put).not.toHaveBeenCalled();
    expect(await statuses()).toEqual([[VIDEO, "done", undefined]]);
  });

  it("una foto del borrador se sube al plan y guarda el id que le da el servidor", async () => {
    await enqueueUploads(ME, [
      {
        target: {
          kind: "draftPhoto",
          planId: PLAN,
          mediaId: DRAFT_PHOTO,
          stopId: STOP_FUSHIMI,
          width: 1600,
          height: 1200,
        },
        file: source("difuminada.jpg"),
        thumb: source("difuminada-thumb.jpg"),
      },
    ]);
    const serverId = "0190a000-0000-7000-8000-0000000000d2";
    const calls = installFakeApi({
      [`POST /v1/mis-planes/${PLAN}/borrador/fotos`]: () => reply(201, { mediaId: serverId }),
    });
    const queryClient = new QueryClient();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    await syncUploads(ME, { queryClient });
    expect(idIn(calls[0]?.body)).toBe(DRAFT_PHOTO);
    expect(await listUploads(ME)).toEqual([
      expect.objectContaining({ id: DRAFT_PHOTO, status: "done", serverId }),
    ]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["planes", ME, "borrador", PLAN] });
  });

  it("nunca envía la cola de una cuenta con la sesión de otra", async () => {
    await enqueueUploads(ME, [photo(P1)]);
    await sessionStore.save(sessionFixture({ user: { id: "otra", emailVerified: true } }));
    const calls = installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
    await syncUploads(ME);
    expect(calls).toEqual([]);
  });
});

describe("límite de subidas (429)", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2030-10-15T10:00:00.000Z") });
  });
  afterEach(() => {
    cancelUploadsResume();
    jest.useRealTimers();
  });

  it("con Retry-After: 45 espera 45 s, sin contarlo como fallo, y después sigue sola", async () => {
    await enqueueUploads(ME, [photo(P1), photo(P2)]);
    let limited = true;
    const calls = installFakeApi({
      [`POST ${base}/fotos`]: () =>
        limited
          ? new Response(JSON.stringify({ error: { code: "RATE_LIMITED", message: "" } }), {
              status: 429,
              headers: { "Content-Type": "application/json", "Retry-After": "45" },
            })
          : reply(201, photoFixture()),
    });
    void startUploadsSync(ME, new QueryClient());
    await jest.advanceTimersByTimeAsync(0);
    expect(photoIds(calls)).toEqual([P1]);
    expect(await waitingUntil(ME)).toBe(Date.parse("2030-10-15T10:00:45.000Z"));
    expect(await statuses()).toEqual([
      [P1, "queued", undefined],
      [P2, "queued", undefined],
    ]);
    expect((await listUploads(ME))[0]?.failures).toBe(0);
    limited = false;
    await jest.advanceTimersByTimeAsync(44_000);
    expect(photoIds(calls)).toEqual([P1]);
    await jest.advanceTimersByTimeAsync(1_000);
    expect(photoIds(calls)).toEqual([P1, P1, P2]);
    expect(await statuses()).toEqual([
      [P1, "done", undefined],
      [P2, "done", undefined],
    ]);
    expect(await waitingUntil(ME)).toBeNull();
  });
});
