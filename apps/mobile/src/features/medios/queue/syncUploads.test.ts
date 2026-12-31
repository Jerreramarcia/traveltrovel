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
  moveMemoryUploads,
  type NewUpload,
  retryUpload,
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
const MEMORY = "0190a000-0000-7000-8000-0000000000e1";
const P1 = "0190a000-0000-7000-8000-0000000000f1";
const P2 = "0190a000-0000-7000-8000-0000000000f2";
const P3 = "0190a000-0000-7000-8000-0000000000f3";
const VIDEO = "0190a000-0000-7000-8000-0000000000a1";
const UPLOADS = `file:///document/uploads/${ME}`;
const put = jest.mocked(putFile);

/** El reloj de los fallos pasajeros: `advance` lo mueve sin esperar. */
function fakeClock() {
  let now = Date.parse("2030-10-15T10:00:00.000Z");
  const spy = jest.spyOn(Date, "now").mockImplementation(() => now);
  return {
    advance: (ms: number) => {
      now += ms;
    },
    restore: () => {
      spy.mockRestore();
    },
  };
}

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
type FakeNetInfo = { __setState(state: object): void };
const netInfo = () => jest.requireMock<FakeNetInfo>("@react-native-community/netinfo");
/** NetInfo dice que hay red, o que no. */
const network = (online: boolean) => {
  netInfo().__setState({
    isConnected: online,
    isInternetReachable: online,
    type: online ? "wifi" : "none",
  });
};
/** La red se corta: NetInfo lo dice y la petición no sale. */
const noNetwork = () => {
  network(false);
  throw new TypeError("Network request failed");
};
/** La petición no llega (plazo, servidor que no responde) aunque NetInfo dice que hay red. */
const neverArrives = () => {
  throw new TypeError("Network request failed");
};
const statuses = async () =>
  (await listUploads(ME)).map((entry) => [entry.id, entry.status, entry.error]);

beforeEach(async () => {
  network(true);
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
  put.mockReset();
  await sessionStore.save(session);
});

describe("syncUploads", () => {
  it("sube primero el recuerdo y después sus fotos, todas hechas y solo con sus miniaturas", async () => {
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
    // Las miniaturas se quedan para la hoja de la cola.
    expect(diskFiles().filter((uri) => uri.startsWith(UPLOADS))).toEqual([
      `${UPLOADS}/${P1}-thumb.jpg`,
      `${UPLOADS}/${P2}-thumb.jpg`,
    ]);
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

  it(`con ${String(MAX_UPLOAD_FAILURES)} fallos del servidor seguidos durante 75 s, falla y deja pasar a las demás`, async () => {
    await enqueueUploads(ME, [photo(P1), photo(P2)]);
    installFakeApi({ [`POST ${base}/fotos`]: () => reply(503) });
    const clock = fakeClock();
    for (let run = 1; run < MAX_UPLOAD_FAILURES; run += 1) {
      await syncUploads(ME);
      clock.advance(20_000);
      expect(await statuses()).toEqual([
        [P1, "queued", undefined],
        [P2, "queued", undefined],
      ]);
    }
    await syncUploads(ME);
    clock.restore();
    const [first] = await listUploads(ME);
    expect(first).toMatchObject({ status: "failed", failures: MAX_UPLOAD_FAILURES });
  });

  it("reenganches seguidos no agotan los reintentos antes de 75 s desde el primer fallo", async () => {
    await enqueueUploads(ME, [photo(P1)]);
    installFakeApi({ [`POST ${base}/fotos`]: () => reply(503) });
    const clock = fakeClock();
    // Diez intentos en 50 s: sigue en cola.
    for (let run = 1; run <= 10; run += 1) {
      await syncUploads(ME);
      clock.advance(5_000);
    }
    expect((await listUploads(ME))[0]).toMatchObject({ status: "queued", failures: 10 });
    // A los 75 s del primero, el siguiente fallo la da por fallada.
    clock.advance(25_000);
    await syncUploads(ME);
    clock.restore();
    expect((await listUploads(ME))[0]).toMatchObject({ status: "failed" });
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
    // Los vídeos cuelgan de la clave del álbum, como el diario: con ella se recargan también.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: photosKey(TRIP_ID) });
    expect(videosKey(TRIP_ID).slice(0, 2)).toEqual([...photosKey(TRIP_ID)]);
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

  it(`con red, una subida que nunca llega cuenta como fallo: a los ${String(MAX_UPLOAD_FAILURES)}, fallada, y la siguiente sube`, async () => {
    await enqueueUploads(ME, [photo(P1), photo(P2)]);
    const calls = installFakeApi({
      [`POST ${base}/fotos`]: () =>
        idIn(calls.at(-1)?.body) === P1 ? neverArrives() : reply(201, photoFixture()),
    });
    const clock = fakeClock();
    for (let run = 1; run < MAX_UPLOAD_FAILURES; run += 1) {
      await syncUploads(ME);
      expect((await listUploads(ME))[0]).toMatchObject({ status: "queued", failures: run });
      clock.advance(20_000);
    }
    await syncUploads(ME);
    clock.restore();
    expect(await statuses()).toEqual([
      [P1, "failed", "No se pudo subir por un problema del servidor."],
      [P2, "done", undefined],
    ]);
  });

  describe("un recuerdo que no se pudo subir", () => {
    const rejectMemory = () => reply(403, { error: { code: "FORBIDDEN", message: "" } });

    it("deja fallados sus medios con su motivo, y lo demás sigue", async () => {
      await enqueueUploads(ME, [memory, photo(P1, MEMORY), photo(P2)]);
      const calls = installFakeApi({
        [`POST ${base}/recuerdos`]: rejectMemory,
        [`POST ${base}/fotos`]: () => reply(201, photoFixture()),
      });
      await syncUploads(ME);
      expect(photoIds(calls)).toEqual([P2]);
      expect(await statuses()).toEqual([
        [MEMORY, "failed", "Ya no puedes añadir fotos a este viaje."],
        [P1, "failed", "Su recuerdo no se pudo subir"],
        [P2, "done", undefined],
      ]);
    });

    it("reintentar el recuerdo (o uno de sus medios) vuelve a poner en cola los dos", async () => {
      await enqueueUploads(ME, [memory, photo(P1, MEMORY)]);
      let answer = rejectMemory;
      const calls = installFakeApi({
        [`POST ${base}/recuerdos`]: () => answer(),
        [`POST ${base}/fotos`]: () => reply(201, photoFixture()),
      });
      await syncUploads(ME);
      await retryUpload(ME, P1);
      expect((await statuses()).map(([, status]) => status)).toEqual(["queued", "queued"]);
      await syncUploads(ME);
      await retryUpload(ME, MEMORY);
      expect((await statuses()).map(([, status]) => status)).toEqual(["queued", "queued"]);
      answer = () => reply(201, {});
      await syncUploads(ME);
      expect(await statuses()).toEqual([
        [MEMORY, "done", undefined],
        [P1, "done", undefined],
      ]);
      expect(photoIds(calls)).toEqual([P1]);
    });
  });

  it("nunca envía la cola de una cuenta con la sesión de otra", async () => {
    await enqueueUploads(ME, [photo(P1)]);
    await sessionStore.save(sessionFixture({ user: { id: "otra", emailVerified: true } }));
    const calls = installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
    await syncUploads(ME);
    expect(calls).toEqual([]);
  });
});

describe("cómo se colocó la foto (placedBy)", () => {
  const fotos = () => installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
  const field = 'name="placedBy"';

  it("se guarda con la entrada y se manda al subir, también tras reabrir la app", async () => {
    const upload = photo(P1);
    if (upload.target.kind === "tripPhoto") upload.target.placedBy = "gps";
    await enqueueUploads(ME, [upload]);
    forgetUploadsMemory();
    const calls = fotos();
    await syncUploads(ME);
    expect(String(calls[0]?.body)).toContain(`${field}\r\n\r\ngps\r\n`);
  });

  it("una entrada encolada antes, sin placedBy, sube sin el campo", async () => {
    await enqueueUploads(ME, [photo(P1)]);
    const calls = fotos();
    await syncUploads(ME);
    expect(calls).toHaveLength(1);
    expect(String(calls[0]?.body)).not.toContain("placedBy");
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

describe("un fallo pasajero con la app abierta", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2030-10-15T10:00:00.000Z") });
  });
  afterEach(() => {
    cancelUploadsResume();
    jest.useRealTimers();
  });

  it("se reanuda sola, cada vez más espaciada, y a los fallos máximos la da por fallida y sigue", async () => {
    await enqueueUploads(ME, [photo(P1), photo(P2)]);
    const calls = installFakeApi({
      [`POST ${base}/fotos`]: () =>
        idIn(calls.at(-1)?.body) === P1 ? reply(503) : reply(201, photoFixture()),
    });
    void startUploadsSync(ME, new QueryClient());
    await jest.advanceTimersByTimeAsync(0);
    expect(photoIds(calls)).toEqual([P1]);
    for (const [index, seconds] of [5, 10, 20, 40].entries()) {
      await jest.advanceTimersByTimeAsync(seconds * 1000 - 1);
      expect(photoIds(calls).filter((id) => id === P1)).toHaveLength(index + 1);
      await jest.advanceTimersByTimeAsync(1);
      expect(photoIds(calls).filter((id) => id === P1)).toHaveLength(index + 2);
    }
    expect(await statuses()).toEqual([
      [P1, "failed", "No se pudo subir por un problema del servidor."],
      [P2, "done", undefined],
    ]);
  });
});

describe("un recuerdo que cambia de sitio con fotos en la cola", () => {
  const to = { dayNumber: 1, stopId: null };
  const patches = (calls: { key: string; body: unknown }[]) =>
    calls.filter((call) => call.key.startsWith("PATCH")).map((call) => [call.key, call.body]);

  it("sube con el sitio con el que se encoló y después la mueve", async () => {
    const calls = installFakeApi({
      [`POST ${base}/fotos`]: () => reply(201, photoFixture({ id: P1 })),
      [`PATCH ${base}/fotos/${P1}`]: () => reply(200, photoFixture({ id: P1 })),
    });
    await enqueueUploads(ME, [photo(P1, MEMORY)]);
    await moveMemoryUploads(ME, MEMORY, to);
    await syncUploads(ME);
    expect(String(calls.find((call) => call.key === `POST ${base}/fotos`)?.body)).toContain(
      STOP_FUSHIMI,
    );
    expect(patches(calls)).toEqual([[`PATCH ${base}/fotos/${P1}`, to]]);
    expect((await listUploads(ME))[0]?.status).toBe("done");
  });

  it("si cambia mientras sube, la mueve al terminar", async () => {
    const calls = installFakeApi({
      [`POST ${base}/fotos`]: async () => {
        await moveMemoryUploads(ME, MEMORY, to);
        return reply(201, photoFixture({ id: P1 }));
      },
      [`PATCH ${base}/fotos/${P1}`]: () => reply(200, photoFixture({ id: P1 })),
    });
    await enqueueUploads(ME, [photo(P1, MEMORY)]);
    await syncUploads(ME);
    expect(patches(calls)).toEqual([[`PATCH ${base}/fotos/${P1}`, to]]);
  });

  it("si moverla falla, sigue en la cola y se reintenta", async () => {
    let broken = true;
    const calls = installFakeApi({
      [`POST ${base}/fotos`]: () => reply(201, photoFixture({ id: P1 })),
      [`PATCH ${base}/fotos/${P1}`]: () =>
        broken
          ? reply(500, { error: { code: "INTERNAL_ERROR", message: "" } })
          : reply(200, photoFixture({ id: P1 })),
    });
    await enqueueUploads(ME, [photo(P1, MEMORY)]);
    await moveMemoryUploads(ME, MEMORY, to);
    await syncUploads(ME);
    expect((await listUploads(ME))[0]?.status).toBe("queued");
    broken = false;
    await syncUploads(ME);
    expect(patches(calls)).toHaveLength(2);
    expect((await listUploads(ME))[0]?.status).toBe("done");
  });
});

describe("syncUploads · al terminar", () => {
  it("no la da por hecha hasta que las consultas se han recargado", async () => {
    await enqueueUploads(ME, [photo(P1)]);
    installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture({ id: P1 })) });
    const queryClient = new QueryClient();
    const seen: unknown[] = [];
    jest.spyOn(queryClient, "invalidateQueries").mockImplementation(async () => {
      seen.push((await listUploads(ME))[0]?.status);
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 5);
      });
      seen.push((await listUploads(ME))[0]?.status);
    });
    await syncUploads(ME, { queryClient });
    expect(seen).toEqual(["uploading", "uploading"]);
    expect((await listUploads(ME))[0]?.status).toBe("done");
  });

  it("una recarga que no acaba no retiene la cola: a los 10 s la da por hecha y sigue", async () => {
    jest.useFakeTimers();
    try {
      await enqueueUploads(ME, [photo(P1), photo(P2)]);
      const calls = installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
      const queryClient = new QueryClient();
      jest
        .spyOn(queryClient, "invalidateQueries")
        .mockImplementation(() => new Promise<void>(() => undefined));
      void syncUploads(ME, { queryClient });
      await jest.advanceTimersByTimeAsync(9_999);
      expect(photoIds(calls)).toEqual([P1]);
      await jest.advanceTimersByTimeAsync(10_001);
      expect(await statuses()).toEqual([
        [P1, "done", undefined],
        [P2, "done", undefined],
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("si su recuerdo cambia de sitio mientras se recarga, también se mueve", async () => {
    await enqueueUploads(ME, [photo(P1, MEMORY)]);
    const calls = installFakeApi({
      [`POST ${base}/fotos`]: () => reply(201, photoFixture({ id: P1 })),
      [`PATCH ${base}/fotos/${P1}`]: () => reply(200, photoFixture({ id: P1 })),
    });
    const queryClient = new QueryClient();
    let moved = false;
    jest.spyOn(queryClient, "invalidateQueries").mockImplementation(async () => {
      if (moved) return;
      moved = true;
      await moveMemoryUploads(ME, MEMORY, { dayNumber: 3, stopId: null });
    });
    await syncUploads(ME, { queryClient });
    expect(calls.find((call) => call.key === `PATCH ${base}/fotos/${P1}`)?.body).toEqual({
      dayNumber: 3,
      stopId: null,
    });
    expect((await listUploads(ME))[0]?.status).toBe("done");
  });
});
