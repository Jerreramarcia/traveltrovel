import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { peekPickedPhotos, setPickedPhotos } from "./pickedPhotos";
import { PickPhotosScreen } from "./PickPhotosScreen";
import { forgetUploadsMemory, listUploads } from "./queue/uploadQueue";
import { renderApp, TRIP_ID, tripFixture } from "./testing";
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
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

type FakeKv = { clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const prepare = jest.mocked(preparePickedPhoto);
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const base = `/v1/viajes/${TRIP_ID}`;
const ME = sessionFixture().user.id;

const asset = (name: string, date?: string) =>
  ({
    uri: `file:///${name}.jpg`,
    assetId: name,
    width: 4032,
    height: 3024,
    ...(date === undefined ? {} : { exif: { DateTimeOriginal: date } }),
  }) as ImagePicker.ImagePickerAsset;

const assets = [
  asset("a1", "2030:10:14 10:00:00"),
  asset("a2", "2030:10:14 18:00:00"),
  asset("a3", "2030:10:15 09:00:00"),
  asset("a4", "2030:10:20 12:00:00"),
  asset("a5"),
];

/** Lo que deja preparar una foto: dos ficheros recodificados en la caché. */
async function prepared(_trip: unknown, photo: PickedPhoto, id: string) {
  const name = photo.asset.assetId ?? "foto";
  const image = new File(`file:///cache/${name}-r.jpg`);
  const thumb = new File(`file:///cache/${name}-m.jpg`);
  image.create();
  thumb.create();
  return await Promise.resolve({
    ok: true as const,
    prepared: {
      upload: {
        target: {
          kind: "tripPhoto" as const,
          tripId: TRIP_ID,
          photoId: id,
          dayNumber: 1,
          stopId: null,
          memoryId: null,
          takenAt: photo.takenAt,
          width: 2048,
          height: 1536,
        },
        file: image.uri,
        thumb: thumb.uri,
      },
      temporary: [image.uri, thumb.uri],
    },
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  prepare.mockImplementation(prepared);
});

function serve(role: "organizer" | "viewer" = "organizer") {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/fotos`]: () => reply(200, { photos: [], nextCursor: null }),
  });
}

const preparedUris = () => prepare.mock.calls.map(([, picked]) => picked.asset.uri);
const preparedIds = () => prepare.mock.calls.map(([, , id]) => id);

describe("PickPhotosScreen", () => {
  it("groups the chosen photos by trip day and proposes the ones from the trip dates", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Te enseñamos las fotos del 14 al 17 oct")).toBeTruthy();
    expect(screen.getByText("Día 1 · Lun 14")).toBeTruthy();
    expect(screen.getByText("Día 2 · Mar 15")).toBeTruthy();
    expect(screen.getByText("Otras fechas")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Foto 1, elegida" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Foto 3, elegida" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Foto 4" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Añadir 3 fotos" })).toBeTruthy();
    expect(screen.queryByText("Google Fotos")).toBeNull();
    expect(screen.queryByText("iCloud")).toBeNull();
  });

  it("choosing and unchoosing changes the count", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Foto 4" }));
    expect(screen.getByRole("button", { name: "Añadir 4 fotos" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Foto 1, elegida" }));
    await fireEvent.press(screen.getByRole("button", { name: "Foto 2, elegida" }));
    await fireEvent.press(screen.getByRole("button", { name: "Foto 3, elegida" }));
    await fireEvent.press(screen.getByRole("button", { name: "Foto 4, elegida" }));
    expect(
      screen.getByRole("button", { name: "Añadir 0 fotos" }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  it("leaves the chosen photos in the upload queue, each with its id, and goes back at once", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(preparedUris()).toEqual(["file:///a1.jpg", "file:///a2.jpg", "file:///a3.jpg"]);
    // Cada foto lleva su id UUID v7 del móvil, y es el de su subida en la cola.
    for (const id of preparedIds()) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(new Set(preparedIds()).size).toBe(3);
    const queued = await listUploads(ME);
    expect(queued.map((entry) => [entry.id, entry.status])).toEqual(
      preparedIds().map((id) => [id, "queued"]),
    );
    // La cola se queda su copia: los temporales de preparar no quedan en el móvil.
    expect(new File("file:///cache/a1-r.jpg").exists).toBe(false);
    // Lo elegido no se queda en memoria.
    expect(peekPickedPhotos(TRIP_ID)).toEqual([]);
  });

  it("a photo that cannot be prepared stays with its reason; the rest are queued", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    prepare
      .mockImplementationOnce(prepared)
      .mockResolvedValueOnce({ ok: false, status: 422, code: "PHOTO_UNREADABLE" });
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
    expect(await screen.findByText("No se pudo leer 1 foto. Quítala y elige otra.")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(await listUploads(ME)).toHaveLength(2);
    // Quedan la que no se pudo leer, ya sin elegir, y las dos que no se eligieron.
    expect(screen.getByRole("button", { name: "Foto 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Foto 3" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Foto 4" })).toBeNull();
    expect(screen.getByRole("button", { name: "Añadir 0 fotos" })).toBeTruthy();
  });

  it("a photo too large even reduced says so", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    prepare.mockResolvedValueOnce({ ok: false, status: 413, code: "FILE_TOO_LARGE" });
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
    expect(
      await screen.findByText(
        "Una de las fotos pesa demasiado incluso reducida. Quítala y vuelve a intentarlo.",
      ),
    ).toBeTruthy();
  });

  it("with nothing chosen it offers to open the gallery", async () => {
    serve();
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    library.mockResolvedValueOnce({ canceled: false, assets: [assets[0]] } as never);
    await fireEvent.press(await screen.findByRole("button", { name: "Abrir la galería" }));
    expect(await screen.findByRole("button", { name: "Añadir 1 foto" })).toBeTruthy();
  });
});

it("offline, the upload button stays on and says they go when the connection is back", async () => {
  await setNetwork({ online: false });
  setPickedPhotos(TRIP_ID, assets);
  await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
  const button = await screen.findByRole("button", { name: "Se subirán al volver la conexión" });
  expect(button).toBeEnabled();
  await fireEvent.press(button);
  await waitFor(async () => {
    expect(await listUploads(ME)).toHaveLength(3);
  });
});
