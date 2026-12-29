import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { Alert } from "react-native";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { AddMemoryScreen, LOCATION_TIMEOUT_MS } from "./AddMemoryScreen";
import { pickVideo } from "./pickVideo";
import { uploadStopVideo } from "./stopMedia";
import { photoFixture, renderApp, STOP_GION, STOP_NISHIKI, TRIP_ID, tripFixture } from "./testing";
import { uploadPickedPhoto } from "./upload";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("./upload", () => ({
  ...jest.requireActual<typeof import("./upload")>("./upload"),
  uploadPickedPhoto: jest.fn(),
}));
jest.mock("./stopMedia", () => ({
  ...jest.requireActual<typeof import("./stopMedia")>("./stopMedia"),
  uploadStopVideo: jest.fn(),
}));
jest.mock("./pickVideo", () => ({ pickVideo: jest.fn() }));
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: () => undefined,
}));

const upload = jest.mocked(uploadPickedPhoto);
const video = jest.mocked(uploadStopVideo);
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const camera = jest.mocked(ImagePicker.launchCameraAsync);
const permission = jest.mocked(ImagePicker.requestCameraPermissionsAsync);
const base = `/v1/viajes/${TRIP_ID}`;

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
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  await setNetwork({ online: true });
  upload.mockResolvedValue({ ok: true, data: photoFixture() });
  video.mockResolvedValue({ ok: true, data: { id: "v1" } });
  library.mockResolvedValue({ canceled: false, assets: [asset] });
});

function serve() {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture()),
    [`GET ${base}/diario`]: () => reply(200, { entries: [], nextCursor: null }),
    [`POST ${base}/recuerdos`]: () => reply(201, {}),
  });
}

const created = (calls: ReturnType<typeof serve>) =>
  calls.filter((call) => call.key === `POST ${base}/recuerdos`).map((call) => call.body);

const save = () => screen.getByRole("button", { name: "Guardar en el diario" });

async function open(travelerCount = 3) {
  await renderApp(<AddMemoryScreen tripId={TRIP_ID} travelerCount={travelerCount} />);
  await screen.findByRole("button", { name: "Elegir de la galería" });
}

describe("AddMemoryScreen", () => {
  it("cannot save without a photo or video", async () => {
    serve();
    await open();
    expect(save().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("proposes the stop by date and location and saves a shared memory with its photo", async () => {
    const calls = serve();
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir de la galería" }));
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
    const [body] = created(calls);
    expect(body).toMatchObject({
      note: "Lo mejor.",
      dayNumber: 1,
      stopId: STOP_GION,
      visibility: "group",
    });
    const [, photo, , memory] = upload.mock.calls[0] ?? [];
    expect(photo?.asset.uri).toBe("file:///a.jpg");
    expect(memory).toEqual({
      memoryId: (body as { id: string }).id,
      dayNumber: 1,
      stopId: STOP_GION,
    });
  });

  it("lets you change the stop and keep it private", async () => {
    const calls = serve();
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir de la galería" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Cambiar" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Mercado Nishiki" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "Compartir con los 3 viajeros" }));
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(created(calls)[0]).toMatchObject({
      note: null,
      stopId: STOP_NISHIKI,
      visibility: "private",
    });
  });

  it("takes a photo with the camera and places it with the device location", async () => {
    const calls = serve();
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
      expect(created(calls)).toHaveLength(1);
    });
    expect(upload.mock.calls[0]?.[1].asset.uri).toBe("file:///a.jpg");
  });

  it("says so when the camera permission is denied", async () => {
    serve();
    permission.mockResolvedValue({ granted: false } as never);
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Hacer foto" }));
    expect(await screen.findByText(/No tenemos permiso para usar la cámara/)).toBeTruthy();
    expect(camera).not.toHaveBeenCalled();
  });

  it("adds a video with pickVideo and retries the upload without creating another memory", async () => {
    const calls = serve();
    const picked = { uri: "file:///v.mp4", durationSeconds: 8, width: 1280, height: 720, size: 1 };
    jest.mocked(pickVideo).mockResolvedValue(picked);
    video.mockResolvedValueOnce({ ok: false, status: 0 });
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir un vídeo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Guardar en el diario" }));
    expect(await screen.findByText(/No hemos podido guardar el recuerdo/)).toBeTruthy();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(created(calls)).toHaveLength(2);
    expect(created(calls)[0]).toEqual(created(calls)[1]);
    expect(video.mock.calls[0]?.[1]).toBe(video.mock.calls[1]?.[1]);
    expect(video.mock.calls[0]?.[2]).toMatchObject({
      memoryId: (created(calls)[0] as { id: string }).id,
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it("says why a video is not accepted", async () => {
    serve();
    jest.mocked(pickVideo).mockResolvedValue({ error: "tooLong" });
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir un vídeo" }));
    expect(await screen.findByText("El vídeo dura más de 30 segundos.")).toBeTruthy();
  });

  it("needs connection to save", async () => {
    serve();
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "Elegir de la galería" }));
    await setNetwork({ online: false });
    await waitFor(() => {
      expect(save().props.accessibilityState).toMatchObject({ disabled: true });
    });
  });
});

it("leaving after a failed save deletes the memory that was left empty", async () => {
  const calls = serve();
  upload.mockResolvedValue({ ok: false, status: 0 });
  await renderApp(<AddMemoryScreen tripId={TRIP_ID} travelerCount={null} />);
  await fireEvent.press(await screen.findByRole("button", { name: "Elegir de la galería" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Guardar en el diario" }));
  expect(await screen.findByText(/No hemos podido guardar el recuerdo/)).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Compartir con los viajeros" })).toBeTruthy();
  await screen.unmount();
  await waitFor(() => {
    expect(calls.some((call) => call.key.startsWith(`DELETE ${base}/recuerdos/`))).toBe(true);
  });
});

it.each([
  ["a server error", () => reply(500, { error: { code: "INTERNAL_ERROR", message: "" } })],
  ["no network", () => Promise.reject(new TypeError("Network request failed"))],
])("says so if deleting the empty memory after leaving fails with %s", async (_, fails) => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const routes: Parameters<typeof installFakeApi>[0] = {
    [`GET ${base}`]: () => reply(200, tripFixture()),
    [`POST ${base}/recuerdos`]: () => reply(201, {}),
  };
  const calls = installFakeApi(routes);
  upload.mockResolvedValue({ ok: false, status: 0 });
  await renderApp(<AddMemoryScreen tripId={TRIP_ID} travelerCount={null} />);
  await fireEvent.press(await screen.findByRole("button", { name: "Elegir de la galería" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Guardar en el diario" }));
  expect(await screen.findByText(/No hemos podido guardar el recuerdo/)).toBeTruthy();
  // El id del recuerdo lo pone la app: la ruta de borrarlo se añade cuando ya se conoce.
  const { id } = created(calls)[0] as { id: string };
  routes[`DELETE ${base}/recuerdos/${id}`] = fails;
  await screen.unmount();
  await waitFor(() => {
    expect(alert).toHaveBeenCalledWith(
      "No se pudo borrar el recuerdo vacío",
      "Sigue en el diario: bórralo desde allí cuando tengas conexión.",
    );
  });
  alert.mockRestore();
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

const second = { ...asset, uri: "file:///b.jpg" };
const deleted = (calls: ReturnType<typeof serve>) =>
  calls.filter((call) => call.key.startsWith(`DELETE ${base}/recuerdos/`));

async function choosePhotos() {
  library.mockResolvedValue({ canceled: false, assets: [asset, second] });
  await open();
  await fireEvent.press(screen.getByRole("button", { name: "Elegir de la galería" }));
  await screen.findByText("Parada detectada");
}

it("leaving while saving and then failing deletes the empty memory", async () => {
  const calls = serve();
  let fail: () => void = () => undefined;
  upload.mockReturnValue(
    new Promise((resolve) => {
      fail = () => {
        resolve({ ok: false, status: 0 });
      };
    }),
  );
  await open();
  await fireEvent.press(screen.getByRole("button", { name: "Elegir de la galería" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Guardar en el diario" }));
  await waitFor(() => {
    expect(upload).toHaveBeenCalled();
  });
  await screen.unmount();
  expect(deleted(calls)).toHaveLength(0);
  await act(async () => {
    fail();
    await Promise.resolve();
  });
  await waitFor(() => {
    expect(deleted(calls)).toHaveLength(1);
  });
  expect(mockRouter.back).not.toHaveBeenCalled();
});

it("says how many photos were saved and retries only the rest with the same ids", async () => {
  const calls = serve();
  upload
    .mockResolvedValueOnce({ ok: true, data: photoFixture() })
    .mockResolvedValueOnce({ ok: false, status: 0 });
  await choosePhotos();
  await fireEvent.press(save());
  expect(
    await screen.findByText("Se han guardado 1 de 2 fotos. Pulsa de nuevo para subir las demás."),
  ).toBeTruthy();
  await fireEvent.press(save());
  await waitFor(() => {
    expect(mockRouter.back).toHaveBeenCalled();
  });
  expect(upload.mock.calls.map((call) => call[1].asset.uri)).toEqual([
    "file:///a.jpg",
    "file:///b.jpg",
    "file:///b.jpg",
  ]);
  expect(upload.mock.calls[2]?.[2]).toBe(upload.mock.calls[1]?.[2]);
  expect(deleted(calls)).toHaveLength(0);
});

it.each([
  [429, "RATE_LIMITED", /Se han guardado 1 de 2 fotos\. Has subido muchas fotos seguidas/],
  [413, "FILE_TOO_LARGE", /Se han guardado 1 de 2 fotos\. Una de las demás pesa demasiado/],
])("maps %i in a partial failure", async (status, code, text) => {
  serve();
  upload
    .mockResolvedValueOnce({ ok: true, data: photoFixture() })
    .mockResolvedValueOnce({ ok: false, status, code });
  await choosePhotos();
  await fireEvent.press(save());
  expect(await screen.findByText(text)).toBeTruthy();
});

it("changing something before retrying deletes the old memory first", async () => {
  const calls = serve();
  upload
    .mockResolvedValueOnce({ ok: true, data: photoFixture() })
    .mockResolvedValueOnce({ ok: false, status: 0 });
  await choosePhotos();
  await fireEvent.press(save());
  await screen.findByText(/Se han guardado 1 de 2 fotos/);
  await fireEvent.changeText(screen.getByLabelText("Nota (opcional)"), "Otra.");
  await fireEvent.press(save());
  await waitFor(() => {
    expect(mockRouter.back).toHaveBeenCalled();
  });
  const writes = calls.filter((call) => !call.key.startsWith("GET")).map((call) => call.key);
  const [first] = created(calls) as { id: string }[];
  expect(writes).toEqual([
    `POST ${base}/recuerdos`,
    `DELETE ${base}/recuerdos/${first?.id ?? ""}`,
    `POST ${base}/recuerdos`,
  ]);
  expect(upload).toHaveBeenCalledTimes(4);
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
  await fireEvent.press(screen.getByRole("button", { name: "Elegir de la galería" }));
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
    expect(screen.getByText("Parada")).toBeTruthy();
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
  await fireEvent.press(screen.getByRole("button", { name: "Elegir un vídeo" }));
  expect(await screen.findByText(/Día \d, sin parada/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Cambiar" })).toBeTruthy();
});
