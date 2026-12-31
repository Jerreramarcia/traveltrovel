import type { ImagePickerAsset } from "expo-image-picker";
import { apiBaseUrl, getApiClient, getUploadClient } from "../../lib/api";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { uploadPhoto } from "./api";
import { photoFixture, PHOTO_A, STOP_FUSHIMI, TRIP_ID, tripFixture } from "./testing";
import { pickedPhoto, preparePickedPhoto } from "./upload";

jest.mock("../../lib/api");
jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation(() => ({
    size: 1000,
    bytes: () =>
      Promise.resolve(
        jest.requireActual<typeof import("@app/shared/testing")>("@app/shared/testing").jpegIos(),
      ),
    write: () => Promise.resolve(),
  })),
}));

type Mock = { saveAsync: jest.Mock };
const { saveAsync } = jest.requireMock<{ __mock: Mock }>("expo-image-manipulator").__mock;

const base = `/v1/viajes/${TRIP_ID}`;
let append: jest.SpyInstance<void, [string, unknown]>;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  // El `FormData` de Node convierte en texto las partes que no son `Blob`: se miran las llamadas a
  // `append` tal cual.
  append = jest.spyOn(FormData.prototype, "append");
});

afterEach(() => {
  append.mockRestore();
});

const parts = () => Object.fromEntries(append.mock.calls.map(([key, value]) => [key, value]));

// Cualquier función que lea los bytes del fichero.
const readsBytes: unknown = expect.any(Function);

type FilePart = { name: string; type: string; bytes: () => Promise<Uint8Array> };

/** El fichero del móvil del que lee sus bytes una parte (`File` de expo-file-system). */
async function sourceOf(part: unknown): Promise<string> {
  const { File } = jest.requireMock<{ File: jest.Mock }>("expo-file-system");
  File.mockClear();
  await (part as FilePart).bytes();
  return (File.mock.calls[0] as [string])[0];
}

describe("uploadPhoto", () => {
  it("sends only the fields of the contract, with both images as JPEG parts expo/fetch can send", async () => {
    const calls = installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
    const result = await uploadPhoto(TRIP_ID, {
      id: PHOTO_A,
      takenAt: "2030-10-15T09:30",
      dayNumber: 2,
      stopId: STOP_FUSHIMI,
      width: 2048,
      height: 1536,
      image: "file:///grande.jpg",
      thumb: "file:///mini.jpg",
    });
    expect(result.ok).toBe(true);
    expect(calls.map((call) => call.key)).toEqual([`POST ${base}/fotos`]);
    // Por el cliente de subidas, con su propio plazo (más largo).
    expect(getUploadClient).toHaveBeenCalledTimes(1);
    expect(getApiClient).not.toHaveBeenCalled();
    expect(append.mock.calls.map(([key]) => key)).toEqual([
      "id",
      "takenAt",
      "dayNumber",
      "stopId",
      "width",
      "height",
      "image",
      "thumb",
    ]);
    expect(parts()).toEqual({
      id: PHOTO_A,
      takenAt: "2030-10-15T09:30",
      dayNumber: "2",
      stopId: STOP_FUSHIMI,
      width: "2048",
      height: "1536",
      // Sin `uri`: el `fetch` de Expo rechaza la parte `{ uri }` de React Native antes de enviar.
      image: { name: `${PHOTO_A}.jpg`, type: "image/jpeg", bytes: readsBytes },
      thumb: { name: `${PHOTO_A}-thumb.jpg`, type: "image/jpeg", bytes: readsBytes },
    });
    expect(await sourceOf(parts().image)).toBe("file:///grande.jpg");
    expect(await sourceOf(parts().thumb)).toBe("file:///mini.jpg");
  });

  it("leaves out the optional fields that are null", async () => {
    installFakeApi({ [`POST ${base}/fotos`]: () => reply(201, photoFixture()) });
    await uploadPhoto(TRIP_ID, {
      id: PHOTO_A,
      takenAt: null,
      dayNumber: null,
      stopId: null,
      width: 800,
      height: 600,
      image: "file:///grande.jpg",
      thumb: "file:///mini.jpg",
    });
    expect(append.mock.calls.map(([key]) => key)).toEqual([
      "id",
      "width",
      "height",
      "image",
      "thumb",
    ]);
  });
});

describe("preparePickedPhoto", () => {
  // Foto del 15 de octubre de 2030 hecha a unos metros de Fushimi Inari (día 2).
  const asset = {
    uri: "file:///DCIM/IMG_0001.jpg",
    assetId: "IMG_0001",
    width: 4032,
    height: 3024,
    exif: {
      DateTimeOriginal: "2030:10:15 09:30:00",
      GPSLatitude: 34.96715,
      GPSLatitudeRef: "N",
      GPSLongitude: 135.77275,
      GPSLongitudeRef: "E",
    },
  } as unknown as ImagePickerAsset;

  it("places the photo on the phone and queues the re-encoded files, never the coordinates", async () => {
    saveAsync
      .mockResolvedValueOnce({ uri: "file:///grande.jpg", width: 2048, height: 1536 })
      .mockResolvedValueOnce({ uri: "file:///mini.jpg", width: 400, height: 300 });
    const result = await preparePickedPhoto(tripFixture(), pickedPhoto(asset), PHOTO_A);
    expect(result).toEqual({
      ok: true,
      prepared: {
        upload: {
          target: {
            kind: "tripPhoto",
            tripId: TRIP_ID,
            photoId: PHOTO_A,
            takenAt: "2030-10-15T09:30",
            dayNumber: 2,
            stopId: STOP_FUSHIMI,
            placedBy: "gps",
            memoryId: null,
            width: 2048,
            height: 1536,
          },
          // Se suben los ficheros recodificados, nunca el original.
          file: "file:///grande.jpg",
          thumb: "file:///mini.jpg",
        },
        temporary: ["file:///grande.jpg", "file:///mini.jpg"],
      },
    });
    // Ni las coordenadas ni el fichero original van en la cola.
    const queued = JSON.stringify(result);
    expect(queued).not.toContain("34.96");
    expect(queued).not.toContain("135.77");
    expect(queued).not.toContain("IMG_0001");
    expect(queued).not.toMatch(/GPSL|latitude|longitude|"lat"|"lng"|coords/i);
  });

  it("a photo of a memory goes with the memory and its placement", async () => {
    const picked = pickedPhoto({ uri: "file:///a.jpg", width: 10, height: 10 });
    const result = await preparePickedPhoto(tripFixture(), picked, PHOTO_A, {
      memoryId: "m-1",
      dayNumber: 2,
      stopId: null,
    });
    expect(result.ok && result.prepared.upload.target).toMatchObject({
      memoryId: "m-1",
      dayNumber: 2,
      stopId: null,
    });
  });

  const placedByOfUpload = async (
    source: ImagePickerAsset,
    chosen?: Parameters<typeof preparePickedPhoto>[3],
  ) => {
    saveAsync
      .mockResolvedValueOnce({ uri: "file:///grande.jpg", width: 2048, height: 1536 })
      .mockResolvedValueOnce({ uri: "file:///mini.jpg", width: 400, height: 300 });
    const result = await preparePickedPhoto(tripFixture(), pickedPhoto(source), PHOTO_A, chosen);
    const target = result.ok ? result.prepared.upload.target : null;
    return target?.kind === "tripPhoto" ? target.placedBy : undefined;
  };

  it("with a date and no coordinates it is placed by time; without a date, by hand", async () => {
    const dated = { ...asset, exif: { DateTimeOriginal: "2030:10:15 09:30:00" } };
    expect(await placedByOfUpload(dated)).toBe("time");
    expect(await placedByOfUpload({ uri: "file:///a.jpg", width: 10, height: 10 })).toBe("manual");
  });

  it("a place chosen from a stop is by hand even if the location agrees", async () => {
    const chosen = { dayNumber: 2, stopId: STOP_FUSHIMI };
    expect(await placedByOfUpload(asset, chosen)).toBe("manual");
    expect(await placedByOfUpload(asset, { ...chosen, placedBy: "gps" })).toBe("gps");
  });

  it("says why when the photo cannot be re-encoded", async () => {
    saveAsync.mockRejectedValueOnce(new Error("sin memoria"));
    const result = await preparePickedPhoto(tripFixture(), pickedPhoto(asset), PHOTO_A);
    expect(result).toEqual({ ok: false, status: 422, code: "PHOTO_UNREADABLE" });
  });
});

describe("409 ID_CONFLICT al reintentar una foto", () => {
  const upload = {
    id: PHOTO_A,
    takenAt: "2030-10-14T10:00",
    dayNumber: 1,
    stopId: STOP_FUSHIMI,
    width: 2048,
    height: 1536,
    image: "file:///image.jpg",
    thumb: "file:///thumb.jpg",
  };
  const list = (photos: unknown[]) => () => reply(200, { photos, nextCursor: null });

  it("si la foto ya está en el servidor con lo mismo, se da por hecha", async () => {
    const stored = photoFixture({ mine: true });
    installFakeApi({
      [`POST ${base}/fotos`]: () => apiError(409, "ID_CONFLICT"),
      [`GET ${base}/fotos`]: list([photoFixture({ id: "otra" }), stored]),
    });
    expect(await uploadPhoto(TRIP_ID, upload)).toEqual({ ok: true, data: stored });
  });

  it("si las medidas no coinciden o no es tuya, sigue siendo el error", async () => {
    installFakeApi({
      [`POST ${base}/fotos`]: () => apiError(409, "ID_CONFLICT"),
      [`GET ${base}/fotos`]: list([photoFixture({ mine: true, width: 100 })]),
    });
    expect(await uploadPhoto(TRIP_ID, upload)).toMatchObject({ ok: false, status: 409 });
  });
});
