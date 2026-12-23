import { File } from "expo-file-system";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { downloadWithSession, fileCache } from "./fileCache";
import { diskFiles, resetDisk } from "./testing";

jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const ANA = "5b0f2a0e-0000-4000-8000-0000000000a1";
const LUIS = "5b0f2a0e-0000-4000-8000-0000000000b2";
const TRIP = "0190a000-0000-7000-8000-000000000001";
const OTHER_TRIP = "0190a000-0000-7000-8000-000000000002";
const key = (trip: string, name: string) => `trips/${trip}/bookings/b1/${name}`;
const download = jest.fn((target: File) => {
  target.create();
  return Promise.resolve();
});

beforeEach(() => {
  jest.clearAllMocks();
  resetDisk();
});

describe("fileCache", () => {
  it("guarda el fichero en la carpeta de la cuenta y la segunda vez no lo baja", async () => {
    const uri = await fileCache.get(ANA, key(TRIP, "f1.pdf"), download);
    expect(uri).toBe(`file:///document/files/${ANA}/trips/${TRIP}/bookings/b1/f1.pdf`);
    expect(await fileCache.get(ANA, key(TRIP, "f1.pdf"), download)).toBe(uri);
    expect(download).toHaveBeenCalledTimes(1);
    expect(fileCache.peek(ANA, key(TRIP, "f1.pdf"))).toBe(uri);
    // Otra cuenta no ve el de Ana.
    expect(fileCache.peek(LUIS, key(TRIP, "f1.pdf"))).toBeNull();
  });

  it("si la descarga falla devuelve null y no deja nada", async () => {
    const failing = jest.fn(() => Promise.reject(new Error("sin red")));
    expect(await fileCache.get(ANA, key(TRIP, "f1.pdf"), failing)).toBeNull();
    expect(diskFiles()).toEqual([]);
  });

  it("no acepta claves que salgan de la carpeta", async () => {
    expect(await fileCache.get(ANA, "trips/../../otra/f1", download)).toBeNull();
    expect(download).not.toHaveBeenCalled();
  });

  it("clearTrip borra solo ese viaje y clear toda la cuenta", async () => {
    await fileCache.get(ANA, key(TRIP, "f1.pdf"), download);
    await fileCache.get(ANA, key(OTHER_TRIP, "f2.pdf"), download);
    await fileCache.get(LUIS, key(TRIP, "f3.pdf"), download);
    expect(fileCache.tripIds(ANA).sort()).toEqual([TRIP, OTHER_TRIP].sort());
    fileCache.clearTrip(ANA, TRIP);
    expect(fileCache.peek(ANA, key(TRIP, "f1.pdf"))).toBeNull();
    expect(fileCache.peek(ANA, key(OTHER_TRIP, "f2.pdf"))).not.toBeNull();
    fileCache.clear(ANA);
    expect(diskFiles()).toEqual([
      `file:///document/files/${LUIS}/trips/${TRIP}/bookings/b1/f3.pdf`,
    ]);
  });

  it("lo que termina de bajar después de borrar la cuenta no se queda", async () => {
    let finish: () => void = () => undefined;
    const slow = (target: File) =>
      new Promise<void>((resolve) => {
        finish = () => {
          target.create();
          resolve();
        };
      });
    const pending = fileCache.get(ANA, key(TRIP, "f1.pdf"), slow);
    await Promise.resolve();
    fileCache.clear(ANA);
    finish();
    expect(await pending).toBeNull();
    expect(diskFiles()).toEqual([]);
  });
});

describe("downloadWithSession", () => {
  it("baja con la sesión de esa cuenta", async () => {
    await sessionStore.save(sessionFixture({ user: { id: ANA, emailVerified: true } }));
    const target = new File("file:///document/x");
    await downloadWithSession(ANA, "http://api.test/f")(target);
    expect(File.downloadFileAsync).toHaveBeenCalledWith("http://api.test/f", target, {
      headers: { Authorization: "Bearer access-1" },
      idempotent: true,
    });
  });

  it("no baja nada si la sesión es de otra cuenta", async () => {
    await sessionStore.save(sessionFixture({ user: { id: LUIS, emailVerified: true } }));
    await expect(
      downloadWithSession(ANA, "http://api.test/f")(new File("file:///document/x")),
    ).rejects.toThrow();
    expect(File.downloadFileAsync).not.toHaveBeenCalled();
  });
});
