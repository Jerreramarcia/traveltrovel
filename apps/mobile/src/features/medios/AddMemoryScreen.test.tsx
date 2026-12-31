import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Asset, getPermissionsAsync } from "expo-media-library";
import * as Location from "expo-location";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { AddMemoryScreen } from "./AddMemoryScreen";
import { LOCATION_TIMEOUT_MS } from "./camera";
import { pickVideo } from "./pickVideo";
import {
  enqueueUploads,
  forgetUploadsMemory,
  failUpload,
  listUploads,
  type UploadTarget,
} from "./queue/uploadQueue";
import { prepareVideoUpload } from "./stopMedia";
import {
  entryFixture,
  photoFixture,
  photoId,
  renderApp,
  STOP_GION,
  STOP_NISHIKI,
  TRIP_ID,
  tripFixture,
} from "./testing";
import { type PickedPhoto, preparePickedPhoto } from "./upload";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("./upload", () => ({
  ...jest.requireActual<typeof import("./upload")>("./upload"),
  preparePickedPhoto: jest.fn(),
}));
jest.mock("./stopMedia", () => ({
  ...jest.requireActual<typeof import("./stopMedia")>("./stopMedia"),
  prepareVideoUpload: jest.fn(),
}));
jest.mock("./pickVideo", () => ({ pickVideo: jest.fn() }));
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: () => undefined,
  // La pregunta al salir se prueba con el navegador de verdad en AddMemoryScreen.nav.test.tsx.
  usePreventRemove: () => () => undefined,
}));

type FakeKv = { clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const prepare = jest.mocked(preparePickedPhoto);
const prepareVideo = jest.mocked(prepareVideoUpload);
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const camera = jest.mocked(ImagePicker.launchCameraAsync);
const permission = jest.mocked(ImagePicker.requestCameraPermissionsAsync);
const base = `/v1/viajes/${TRIP_ID}`;
const ME = sessionFixture().user.id;

function tempFile(name: string): string {
  const file = new File(`file:///cache/${name}`);
  file.create();
  return file.uri;
}

/** Lo que deja preparar una foto: dos ficheros recodificados en la caché. */
async function preparedPhoto(
  _trip: unknown,
  photo: PickedPhoto,
  id: string,
  memory?: { memoryId?: string; dayNumber: number | null; stopId: string | null },
) {
  const name = photo.asset.uri.replace("file:///", "");
  const image = tempFile(`r-${name}`);
  const thumb = tempFile(`m-${name}`);
  return await Promise.resolve({
    ok: true as const,
    prepared: {
      upload: {
        target: {
          kind: "tripPhoto" as const,
          tripId: TRIP_ID,
          photoId: id,
          dayNumber: memory?.dayNumber ?? 1,
          stopId: memory?.stopId ?? null,
          memoryId: memory?.memoryId ?? null,
          takenAt: photo.takenAt,
          width: 2048,
          height: 1536,
        },
        file: image,
        thumb,
      },
      temporary: [image, thumb],
    },
  });
}

/** Lo que hay en la cola: el destino de cada subida, en orden. */
const queued = async (): Promise<UploadTarget[]> =>
  (await listUploads(ME)).map((entry) => entry.target);

// A 100 m de Gion, el día 1 a las 16:02.
const asset = {
  uri: "file:///a.jpg",
  width: 4032,
  height: 3024,
  exif: {
    DateTimeOriginal: "2030:10:14 16:02:00",
    GPSLatitude: 35.0038,
    GPSLatitudeRef: "N",
    GPSLongitude: 135.7757,
    GPSLongitudeRef: "E",
  },
} as ImagePicker.ImagePickerAsset;

beforeEach(async () => {
  jest.clearAllMocks();
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  await setNetwork({ online: true });
  prepare.mockImplementation(preparedPhoto);
  library.mockResolvedValue({ canceled: false, assets: [asset] });
});

function serve() {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture()),
    [`GET ${base}/diario`]: () => reply(200, { entries: [], nextCursor: null }),
  });
}

const save = () => screen.getByRole("button", { name: "Guardar en el diario" });

async function open(travelerCount = 3) {
  await renderApp(<AddMemoryScreen tripId={TRIP_ID} travelerCount={travelerCount} />);
  await screen.findByRole("button", { name: "Elegir fotos" });
}

describe("AddMemoryScreen", () => {
  it("cannot save without a note or a photo, and says why", async () => {
    serve();
    await open();
    expect(save().props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText("Escribe una nota o añade una foto")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Nota (opcional)"), "Solo texto.");
    expect(save()).toBeEnabled();
    expect(screen.queryByText("Escribe una nota o añade una foto")).toBeNull();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(await queued()).toMatchObject([{ kind: "memory", input: { note: "Solo texto." } }]);
  });

  it("a second camera photo adds to the first; each one has its «x»", async () => {
    serve();
    permission.mockResolvedValue({ granted: true } as never);
    camera
      .mockResolvedValueOnce({ canceled: false, assets: [asset] })
      .mockResolvedValueOnce({ canceled: false, assets: [{ ...asset, uri: "file:///b.jpg" }] });
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Hacer foto" }));
    await fireEvent.press(screen.getByRole("button", { name: "Hacer foto" }));
    expect(await screen.findByRole("button", { name: "Quitar foto 2" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Quitar foto 1" }));
    expect(screen.getByRole("button", { name: "Quitar foto 1" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Quitar foto 2" })).toBeNull();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(prepare.mock.calls.map((call) => call[1].asset.uri)).toEqual(["file:///b.jpg"]);
  });

  it("a memory takes photos or one video, not both, and says so", async () => {
    serve();
    const reason = "Un recuerdo lleva fotos o un vídeo, no los dos";
    const video = () => screen.getByRole("button", { name: "Vídeo (máx. 30 s)" });
    const sources = ["Hacer foto", "Elegir fotos"];
    jest.mocked(pickVideo).mockResolvedValue({
      uri: "file:///v.mp4",
      durationSeconds: 8,
      width: 1280,
      height: 720,
      size: 1,
    });
    await open();
    expect(screen.queryByText(reason)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir fotos" }));
    expect(video()).toBeDisabled();
    expect(screen.getByText(reason)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Quitar foto 1" }));
    expect(video()).toBeEnabled();
    await fireEvent.press(video());
    for (const name of sources) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.getByText(reason)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Quitar vídeo" }));
    for (const name of sources) {
      expect(screen.getByRole("button", { name })).toBeEnabled();
    }
  });

  it("choosing from the gallery adds to what there is, without repeating", async () => {
    serve();
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir fotos" }));
    library.mockResolvedValue({
      canceled: false,
      assets: [asset, { ...asset, uri: "file:///b.jpg" }],
    });
    await fireEvent.press(screen.getByRole("button", { name: "Añadir" }));
    expect(await screen.findByRole("button", { name: "Quitar foto 2" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Quitar foto 3" })).toBeNull();
  });

  it("proposes the stop by date and location and queues a shared memory before its photo", async () => {
    serve();
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir fotos" }));
    expect(await screen.findByText("Parada detectada")).toBeTruthy();
    expect(screen.getByText("Gion · 16:02")).toBeTruthy();
    expect(
      screen.getByRole("checkbox", { name: "Compartir con los 3 viajeros" }).props
        .accessibilityState,
    ).toMatchObject({ checked: true });
    await fireEvent.changeText(screen.getByLabelText("Nota (opcional)"), "Lo mejor.");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    const [memory, photo] = await queued();
    expect(memory).toMatchObject({
      kind: "memory",
      tripId: TRIP_ID,
      input: { note: "Lo mejor.", dayNumber: 1, stopId: STOP_GION, visibility: "group" },
    });
    const memoryId = memory?.kind === "memory" ? memory.memoryId : "";
    expect(memoryId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(prepare.mock.calls[0]?.[1].asset.uri).toBe("file:///a.jpg");
    expect(prepare.mock.calls[0]?.[3]).toEqual({
      memoryId,
      dayNumber: 1,
      stopId: STOP_GION,
      placedBy: "gps",
    });
    expect(photo).toMatchObject({ kind: "tripPhoto", memoryId });
  });

  it("lets you change the stop and keep it private", async () => {
    serve();
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir fotos" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Cambiar" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Mercado Nishiki" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "Compartir con los 3 viajeros" }));
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect((await queued())[0]).toMatchObject({
      input: { note: null, stopId: STOP_NISHIKI, visibility: "private" },
    });
    expect(prepare.mock.calls[0]?.[3]).toMatchObject({ placedBy: "manual" });
  });

  it("opened from a stop, its photos are «manual» even if the location agrees", async () => {
    serve();
    await renderApp(
      <AddMemoryScreen
        tripId={TRIP_ID}
        travelerCount={3}
        initialPlace={{ dayNumber: 1, stopId: STOP_GION }}
      />,
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Elegir fotos" }));
    await screen.findByText("Gion · 16:02");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(prepare).toHaveBeenCalled();
    });
    expect(prepare.mock.calls[0]?.[3]).toMatchObject({ stopId: STOP_GION, placedBy: "manual" });
  });

  it("takes a photo with the camera and places it with the device location", async () => {
    serve();
    permission.mockResolvedValue({ granted: true } as never);
    camera.mockResolvedValue({
      canceled: false,
      assets: [{ ...asset, exif: { DateTimeOriginal: "2030:10:14 11:00:00" } }],
    });
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
      granted: true,
    } as never);
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValue({
      coords: { latitude: 35.005, longitude: 135.765 },
    } as never);
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Hacer foto" }));
    expect(await screen.findByText("Mercado Nishiki · 11:00")).toBeTruthy();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect((await queued()).map((target) => target.kind)).toEqual(["memory", "tripPhoto"]);
    expect(prepare.mock.calls[0]?.[1].asset.uri).toBe("file:///a.jpg");
    // La foto de la cámara se queda también en el carrete.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(Asset.create).toHaveBeenCalledWith("file:///a.jpg");
  });

  it("without gallery permission the camera photo is still used, and it says so", async () => {
    serve();
    permission.mockResolvedValue({ granted: true } as never);
    camera.mockResolvedValue({ canceled: false, assets: [asset] });
    jest
      .mocked(getPermissionsAsync)
      .mockResolvedValueOnce({ granted: false, canAskAgain: false } as never);
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Hacer foto" }));
    expect(await screen.findByText(/falta el permiso/)).toBeTruthy();
    await waitFor(() => {
      expect(save()).toBeEnabled();
    });
  });

  it("says so when the camera permission is denied", async () => {
    serve();
    permission.mockResolvedValue({ granted: false } as never);
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Hacer foto" }));
    expect(await screen.findByText(/No tenemos permiso para usar la cámara/)).toBeTruthy();
    expect(camera).not.toHaveBeenCalled();
  });

  it("adds a video with pickVideo and queues it after its memory", async () => {
    serve();
    const picked = {
      uri: tempFile("v.mp4"),
      durationSeconds: 8,
      width: 1280,
      height: 720,
      size: 1,
    };
    jest.mocked(pickVideo).mockResolvedValue(picked);
    prepareVideo.mockImplementation(async (tripId, video, id, placement) => {
      const poster = tempFile("portada.jpg");
      return await Promise.resolve({
        ok: true as const,
        prepared: {
          upload: {
            target: {
              kind: "tripVideo" as const,
              tripId,
              videoId: id,
              dayNumber: placement.dayNumber,
              stopId: placement.stopId,
              memoryId: placement.memoryId ?? null,
              durationSeconds: video.durationSeconds,
              width: video.width,
              height: video.height,
              posterUri: poster,
            },
            file: video.uri,
            thumb: null,
          },
          temporary: [poster],
        },
      });
    });
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Vídeo (máx. 30 s)" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Guardar en el diario" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    const [memory, video] = await queued();
    expect(prepareVideo.mock.calls[0]?.[1]).toBe(picked);
    expect(video).toMatchObject({
      kind: "tripVideo",
      memoryId: memory?.kind === "memory" ? memory.memoryId : "",
    });
    expect(prepare).not.toHaveBeenCalled();
    // El vídeo de la galería sigue donde estaba: la cola sube su copia.
    expect(new File("file:///cache/v.mp4").exists).toBe(true);
  });

  it("if a photo cannot be prepared, nothing is queued and it says why", async () => {
    serve();
    library.mockResolvedValue({
      canceled: false,
      assets: [asset, { ...asset, uri: "file:///b.jpg" }],
    });
    prepare
      .mockImplementationOnce(preparedPhoto)
      .mockResolvedValueOnce({ ok: false, status: 413, code: "FILE_TOO_LARGE" });
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir fotos" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Guardar en el diario" }));
    expect(await screen.findByText(/Pesa demasiado/)).toBeTruthy();
    expect(await queued()).toEqual([]);
    expect(mockRouter.back).not.toHaveBeenCalled();
    // Lo preparado para la primera no se queda en el móvil.
    expect(new File("file:///cache/r-a.jpg").exists).toBe(false);
  });

  it("says why a video is not accepted", async () => {
    serve();
    jest.mocked(pickVideo).mockResolvedValue({ error: "tooLong" });
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Vídeo (máx. 30 s)" }));
    expect(await screen.findByText("El vídeo dura más de 30 segundos.")).toBeTruthy();
  });

  it("without network it queues the memory and its photos, leaves and says so", async () => {
    serve();
    await open();
    await setNetwork({ online: false });
    await fireEvent.press(screen.getByRole("button", { name: "Elegir fotos" }));
    await fireEvent.changeText(screen.getByLabelText("Nota (opcional)"), "Sin cobertura.");
    await fireEvent.press(
      await screen.findByRole("button", { name: "Se subirá al volver la conexión" }),
    );
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(await queued()).toMatchObject([
      { kind: "memory", input: { note: "Sin cobertura." } },
      { kind: "tripPhoto" },
    ]);
    expect(screen.getByText("Se subirá al volver la conexión")).toBeTruthy();
  });
});

it("while it looks for the location, «Cambiar» and «Hacer foto» are off", async () => {
  serve();
  permission.mockResolvedValue({ granted: true } as never);
  camera.mockResolvedValue({ canceled: false, assets: [{ ...asset, exif: {} }] });
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValue({ granted: true } as never);
  jest.mocked(Location.getCurrentPositionAsync).mockReturnValue(new Promise(() => undefined));
  await open();
  jest.useFakeTimers();
  try {
    await fireEvent.press(screen.getByRole("button", { name: "Hacer foto" }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000);
    });
    for (const name of ["Cambiar", "Hacer foto"]) {
      expect(screen.getByRole("button", { name }).props.accessibilityState).toMatchObject({
        disabled: true,
      });
    }
    await act(async () => {
      await jest.advanceTimersByTimeAsync(LOCATION_TIMEOUT_MS);
    });
  } finally {
    jest.useRealTimers();
  }
});

it("cannot save while it waits for the location, and gives up after a while", async () => {
  serve();
  permission.mockResolvedValue({ granted: true } as never);
  camera.mockResolvedValue({ canceled: false, assets: [{ ...asset, exif: {} }] });
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValue({ granted: true } as never);
  jest.mocked(Location.getCurrentPositionAsync).mockReturnValue(new Promise(() => undefined));
  await open();
  await fireEvent.press(screen.getByRole("button", { name: "Elegir fotos" }));
  await screen.findByText("Parada detectada");
  jest.useFakeTimers();
  try {
    await fireEvent.press(screen.getByRole("button", { name: "Hacer foto" }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000);
    });
    expect(save().props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(LOCATION_TIMEOUT_MS);
    });
    expect(save().props.accessibilityState).toMatchObject({ disabled: false });
    // La primera sigue siendo la de la galería: la parada propuesta no cambia.
    expect(screen.getByText("Parada detectada")).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

it("a video proposes no stop and says it can be changed", async () => {
  serve();
  jest.mocked(pickVideo).mockResolvedValue({
    uri: "file:///v.mp4",
    durationSeconds: 8,
    width: 1280,
    height: 720,
    size: 1,
  });
  await open();
  await fireEvent.press(screen.getByRole("button", { name: "Vídeo (máx. 30 s)" }));
  expect(await screen.findByText(/Día \d, sin parada/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Cambiar" })).toBeTruthy();
});

it("says «Preparando vídeo…» while the phone re-encodes it", async () => {
  let done: (value: null) => void = () => undefined;
  jest.mocked(pickVideo).mockReturnValueOnce(
    new Promise((resolve) => {
      done = resolve;
    }),
  );
  serve();
  await renderApp(<AddMemoryScreen tripId={TRIP_ID} travelerCount={3} />);
  await fireEvent.press(await screen.findByRole("button", { name: "Vídeo (máx. 30 s)" }));
  expect(screen.getByRole("button", { name: "Preparando vídeo…" })).toBeDisabled();
  await act(async () => {
    done(null);
    await Promise.resolve();
  });
  expect(screen.getByRole("button", { name: "Vídeo (máx. 30 s)" })).toBeEnabled();
});

describe("AddMemoryScreen editing a memory", () => {
  const MEMORY = "0190a000-0000-7000-8000-0000000000e1";
  const entry = entryFixture({
    id: MEMORY,
    mine: true,
    author: "Juanma",
    note: "La sala del fondo.",
    stopId: STOP_GION,
    media: [{ kind: "photo", photo: photoFixture({ id: photoId(1), mine: true }) }],
  });

  function serveEdit(entries = [entry]) {
    return installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/diario`]: () => reply(200, { entries, nextCursor: null }),
      [`PATCH ${base}/recuerdos/${MEMORY}`]: () => reply(200, entry.memory),
      [`PATCH ${base}/fotos/${photoId(1)}`]: () => reply(200, photoFixture({ id: photoId(1) })),
    });
  }
  const edit = () =>
    renderApp(<AddMemoryScreen tripId={TRIP_ID} travelerCount={3} memoryId={MEMORY} />);
  const saveChanges = () => screen.getByRole("button", { name: "Guardar cambios" });
  const patches = (calls: ReturnType<typeof serveEdit>) =>
    calls.filter((call) => call.key.startsWith("PATCH"));

  it("preloads it and saves only what changed", async () => {
    const calls = serveEdit();
    await edit();
    expect(await screen.findByDisplayValue("La sala del fondo.")).toBeTruthy();
    expect(screen.getByText("Gion")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hacer foto" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Quitar foto 1" })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Nota (opcional)"), "Mejor así.");
    await fireEvent.press(screen.getByRole("checkbox", { name: "Compartir con los 3 viajeros" }));
    await fireEvent.press(saveChanges());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(patches(calls).map((call) => call.body)).toEqual([
      { note: "Mejor así.", visibility: "private" },
    ]);
  });

  it("changing the stop takes its photos along", async () => {
    const calls = serveEdit();
    await edit();
    await fireEvent.press(await screen.findByRole("button", { name: "Cambiar" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Mercado Nishiki" }));
    await fireEvent.press(saveChanges());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(patches(calls).map((call) => [call.key, call.body])).toEqual([
      [`PATCH ${base}/recuerdos/${MEMORY}`, { dayNumber: 1, stopId: STOP_NISHIKI }],
      [`PATCH ${base}/fotos/${photoId(1)}`, { dayNumber: 1, stopId: STOP_NISHIKI }],
    ]);
  });

  it("if it cannot be saved it stays, with what was typed", async () => {
    installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/diario`]: () => reply(200, { entries: [entry], nextCursor: null }),
      [`PATCH ${base}/recuerdos/${MEMORY}`]: () =>
        reply(500, { error: { code: "INTERNAL_ERROR", message: "" } }),
    });
    await edit();
    await fireEvent.changeText(await screen.findByDisplayValue("La sala del fondo."), "Otra.");
    await fireEvent.press(saveChanges());
    expect(await screen.findByText(/No pudimos guardar el recuerdo/)).toBeTruthy();
    expect(screen.getByDisplayValue("Otra.")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  /** Una foto del recuerdo que aún no ha subido. */
  const enqueuePhoto = () =>
    enqueueUploads(ME, [
      {
        target: {
          kind: "tripPhoto",
          tripId: TRIP_ID,
          photoId: photoId(2),
          dayNumber: 1,
          stopId: STOP_GION,
          memoryId: MEMORY,
          takenAt: null,
          width: 2048,
          height: 1536,
        },
        file: tempFile("cola.jpg"),
        thumb: tempFile("cola-m.jpg"),
      },
    ]);

  it("changing the stop also changes what is still queued", async () => {
    serveEdit();
    await enqueuePhoto();
    await edit();
    await fireEvent.press(await screen.findByRole("button", { name: "Cambiar" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Mercado Nishiki" }));
    await fireEvent.press(saveChanges());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect((await queued())[0]).toMatchObject({ stopId: STOP_NISHIKI });
  });

  it("a memory with only queued photos can still be made private", async () => {
    const calls = serveEdit([
      { ...entry, memory: entry.memory && { ...entry.memory, note: null }, media: [] },
    ]);
    await enqueuePhoto();
    await edit();
    await fireEvent.press(
      await screen.findByRole("checkbox", { name: "Compartir con los 3 viajeros" }),
    );
    expect(saveChanges()).toBeEnabled();
    await fireEvent.press(saveChanges());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(patches(calls).map((call) => call.body)).toEqual([{ visibility: "private" }]);
  });

  it("if the photos cannot be moved, says the rest is saved and retries only the move", async () => {
    let broken = true;
    const calls = installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/diario`]: () => reply(200, { entries: [entry], nextCursor: null }),
      [`PATCH ${base}/recuerdos/${MEMORY}`]: () => reply(200, entry.memory),
      [`PATCH ${base}/fotos/${photoId(1)}`]: () =>
        broken
          ? reply(500, { error: { code: "INTERNAL_ERROR", message: "" } })
          : reply(200, photoFixture({ id: photoId(1) })),
    });
    await edit();
    await fireEvent.press(await screen.findByRole("button", { name: "Cambiar" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Mercado Nishiki" }));
    const reads = () => calls.filter((call) => call.key === `GET ${base}/diario`).length;
    const before = reads();
    await fireEvent.press(saveChanges());
    expect(
      await screen.findByText(/El recuerdo se ha guardado, pero las fotos no se han movido/),
    ).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
    // El diario se vuelve a pedir: el recuerdo ya está en su parada nueva.
    expect(reads()).toBeGreaterThan(before);
    broken = false;
    await fireEvent.press(saveChanges());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(patches(calls).map((call) => call.key)).toEqual([
      `PATCH ${base}/recuerdos/${MEMORY}`,
      `PATCH ${base}/fotos/${photoId(1)}`,
      `PATCH ${base}/fotos/${photoId(1)}`,
    ]);
  });

  it("says so if the memory is gone", async () => {
    serveEdit([]);
    await edit();
    expect(await screen.findByText("Este recuerdo ya no está.")).toBeTruthy();
  });
});

describe("un recuerdo en cola que no se pudo subir", () => {
  it("se abre con su nota, se edita sin red y vuelve a la cola", async () => {
    installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/diario`]: () => reply(200, { entries: [], nextCursor: null }),
    });
    await enqueueUploads(ME, [
      {
        target: {
          kind: "memory",
          tripId: TRIP_ID,
          memoryId: "m-cola",
          input: { note: "Cena en Gion", dayNumber: 1, stopId: null, visibility: "group" },
        },
        file: null,
        thumb: null,
      },
    ]);
    await failUpload(ME, "m-cola", { error: "No tienes permiso" }, "");
    await renderApp(<AddMemoryScreen tripId={TRIP_ID} travelerCount={3} memoryId="m-cola" />);
    const field = await screen.findByLabelText("Nota (opcional)");
    expect(field).toHaveDisplayValue("Cena en Gion");
    expect(screen.getByText("No tienes permiso")).toBeTruthy();
    await setNetwork({ online: false });
    await fireEvent.changeText(field, "Cena en Gion, con Ana");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar y reintentar" }));
    await waitFor(async () => {
      expect((await listUploads(ME))[0]).toMatchObject({
        status: "queued",
        failures: 0,
        target: { input: { note: "Cena en Gion, con Ana" } },
      });
    });
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
