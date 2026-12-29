import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react-native";
import { File } from "expo-file-system";
import { AppState, type AppStateStatus } from "react-native";
import { resetDisk, setNetwork } from "../../../lib/offlineTesting";
import { sessionStore } from "../../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../../lib/testing";
import { photoFixture, STOP_FUSHIMI, TRIP_ID } from "../testing";
import { enqueueUploads, forgetUploadsMemory, listUploads, type NewUpload } from "./uploadQueue";
import { UploadsSync } from "./UploadsSync";

// La cola de subidas termina sola: al abrir la app con red, al volver la red y al volver la app a
// primer plano. Lo ya subido no se repite.

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockSession = { current: "5b0f2a0e-0000-4000-8000-000000000001" as string | null };
jest.mock("./useUploads", () => ({ useUploadsProfileId: () => mockSession.current }));

type FakeKv = { clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const ME = "5b0f2a0e-0000-4000-8000-000000000001";
const base = `/v1/viajes/${TRIP_ID}`;
const ids = Array.from(
  { length: 10 },
  (_, n) => `0190a000-0000-7000-8000-0000000000${(0xf0 + n).toString(16)}`,
);

function photo(id: string): NewUpload {
  const file = new File(`file:///cache/${id}.jpg`);
  const thumb = new File(`file:///cache/${id}-thumb.jpg`);
  file.create();
  thumb.create();
  return {
    target: {
      kind: "tripPhoto",
      tripId: TRIP_ID,
      photoId: id,
      dayNumber: 2,
      stopId: STOP_FUSHIMI,
      memoryId: null,
      takenAt: null,
      width: 2048,
      height: 1536,
    },
    file: file.uri,
    thumb: thumb.uri,
  };
}

const idIn = (body: unknown) => /name="id"\r\n\r\n([^\r]+)/.exec(String(body))?.[1];
let appStateListeners: ((state: AppStateStatus) => void)[] = [];

beforeEach(async () => {
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
  mockSession.current = ME;
  appStateListeners = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    appStateListeners.push(listener);
    return {
      remove: () => {
        appStateListeners = appStateListeners.filter((other) => other !== listener);
      },
    };
  });
  await sessionStore.save(sessionFixture());
  await setNetwork({ online: true });
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** Deja correr la cola hasta que se para. */
const settle = async () => {
  await act(async () => {
    for (let i = 0; i < 50; i += 1) {
      await new Promise<void>((resolve) => {
        setImmediate(() => {
          resolve();
        });
      });
    }
  });
};

async function renderSync() {
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <UploadsSync />
    </QueryClientProvider>,
  );
  await settle();
}

describe("UploadsSync", () => {
  it("red cortada a mitad de 10 fotos: al volver la red termina sola sin repetir ninguna", async () => {
    await enqueueUploads(ME, ids.map(photo));
    let online = true;
    let sent = 0;
    const calls = installFakeApi({
      [`POST ${base}/fotos`]: () => {
        sent += 1;
        // La red se corta al mandar la cuarta: NetInfo lo dice.
        if (sent === 4) {
          online = false;
          jest
            .requireMock<{ __setState(state: object): void }>("@react-native-community/netinfo")
            .__setState({ isConnected: false, isInternetReachable: false, type: "none" });
        }
        if (!online) throw new TypeError("Network request failed");
        return reply(201, photoFixture());
      },
    });
    await renderSync();
    const statuses = async () => (await listUploads(ME)).map((entry) => entry.status);
    // Sin red no cuenta como fallo.
    expect((await listUploads(ME))[3]?.failures).toBe(0);
    expect(await statuses()).toEqual([
      ...Array<string>(3).fill("done"),
      ...Array<string>(7).fill("queued"),
    ]);

    await setNetwork({ online: false });
    online = true;
    await setNetwork({ online: true });
    await settle();
    expect(await statuses()).toEqual(Array<string>(10).fill("done"));
    const sentIds = calls.map((call) => idIn(call.body));
    // La cuarta se mandó dos veces (la primera no llegó); ninguna otra se repite.
    expect(sentIds).toEqual([...ids.slice(0, 4), ...ids.slice(3)]);
  });

  it("sin red no envía; al volver la red, sí", async () => {
    await setNetwork({ online: false });
    await enqueueUploads(ME, [photo(ids[0] ?? "")]);
    const calls = installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
    await renderSync();
    expect(calls).toEqual([]);
    await setNetwork({ online: true });
    await settle();
    expect(calls).toHaveLength(1);
  });

  it("lo que se encola con la app abierta se sube sin esperar a otro aviso", async () => {
    const calls = installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
    await renderSync();
    await act(async () => {
      await enqueueUploads(ME, [photo(ids[0] ?? "")]);
    });
    await settle();
    expect(calls).toHaveLength(1);
  });

  it("tras un fallo del servidor, vuelve a probar al volver la app a primer plano", async () => {
    await enqueueUploads(ME, [photo(ids[0] ?? "")]);
    let answer = () => reply(503);
    const calls = installFakeApi({ [`POST ${base}/fotos`]: () => answer() });
    await renderSync();
    expect(calls).toHaveLength(1);
    answer = () => reply(201, photoFixture());
    await act(async () => {
      await Promise.resolve();
      for (const listener of appStateListeners) listener("active");
    });
    await settle();
    expect(calls).toHaveLength(2);
    expect((await listUploads(ME)).map((entry) => entry.status)).toEqual(["done"]);
  });

  it("sin sesión no envía nada", async () => {
    mockSession.current = null;
    await enqueueUploads(ME, [photo(ids[0] ?? "")]);
    const calls = installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
    await renderSync();
    expect(calls).toEqual([]);
  });
});
