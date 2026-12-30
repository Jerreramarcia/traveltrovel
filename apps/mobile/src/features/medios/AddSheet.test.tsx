import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { resetDisk } from "../../lib/offlineTesting";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { AddButton } from "./AddButton";
import { AddSheet } from "./AddSheet";
import { peekPickedPhotos } from "./pickedPhotos";
import { preparePhoto } from "./preparePhoto";
import { forgetUploadsMemory, listUploads } from "./queue/uploadQueue";
import { renderApp, STOP_FUSHIMI, TRIP_ID, tripFixture } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("./preparePhoto", () => ({
  ...jest.requireActual<typeof import("./preparePhoto")>("./preparePhoto"),
  preparePhoto: jest.fn(),
}));
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: () => true,
};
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
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const camera = jest.mocked(ImagePicker.launchCameraAsync);
const permission = jest.mocked(ImagePicker.requestCameraPermissionsAsync);
const base = `/v1/viajes/${TRIP_ID}`;
const ME = sessionFixture().user.id;

const asset = { uri: "file:///a.jpg", assetId: "a", width: 4032, height: 3024 };

beforeEach(async () => {
  jest.clearAllMocks();
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  jest.mocked(preparePhoto).mockImplementation(() => {
    const image = new File("file:///cache/r.jpg");
    const thumb = new File("file:///cache/m.jpg");
    image.create();
    thumb.create();
    return Promise.resolve({
      image: { uri: image.uri, width: 2048, height: 1536 },
      thumb: { uri: thumb.uri, width: 400, height: 300 },
    });
  });
  permission.mockResolvedValue({ granted: true } as never);
  camera.mockResolvedValue({ canceled: false, assets: [asset] } as never);
});

const serve = (role: "organizer" | "viewer" = "organizer") =>
  installFakeApi({ [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })) });

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
const queued = async () =>
  (await listUploads(ME)).map((entry) =>
    entry.target.kind === "tripPhoto" ? [entry.target.dayNumber, entry.target.stopId] : null,
  );

describe("AddSheet", () => {
  it("offers the three ways and says who will see them", async () => {
    serve();
    await renderApp(<AddSheet tripId={TRIP_ID} travelerCount={4} />);
    expect(await screen.findByRole("button", { name: /^Hacer foto/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Elegir fotos y vídeos/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Escribir un recuerdo/ })).toBeTruthy();
    expect(screen.getByText("Las verán los 4 viajeros")).toBeTruthy();
  });

  it("from a stop, «Hacer foto» queues with its day and stop, without the pick screen", async () => {
    serve();
    await renderApp(<AddSheet tripId={TRIP_ID} stopId={STOP_FUSHIMI} travelerCount={4} />);
    await press(/^Hacer foto/);
    await waitFor(async () => {
      expect(await queued()).toEqual([[2, STOP_FUSHIMI]]);
    });
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
  });

  it("from a stop, what is chosen in the gallery goes straight to the queue", async () => {
    serve();
    library.mockResolvedValue({ canceled: false, assets: [asset] } as never);
    await renderApp(<AddSheet tripId={TRIP_ID} stopId={STOP_FUSHIMI} travelerCount={4} />);
    await press(/^Elegir fotos y vídeos/);
    await waitFor(async () => {
      expect(await queued()).toEqual([[2, STOP_FUSHIMI]]);
    });
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("from a stop, if some cannot be read it closes and says how many were added", async () => {
    serve();
    library.mockResolvedValue({
      canceled: false,
      assets: [asset, { ...asset, uri: "file:///b.jpg", assetId: "b" }],
    } as never);
    jest.mocked(preparePhoto).mockRejectedValueOnce(new Error("roto"));
    await renderApp(<AddSheet tripId={TRIP_ID} stopId={STOP_FUSHIMI} travelerCount={4} />);
    await press(/^Elegir fotos y vídeos/);
    expect(await screen.findByText("Añadidas 1; 1 no se pudieron leer")).toBeTruthy();
    expect(mockRouter.back).toHaveBeenCalled();
    expect(await listUploads(ME)).toHaveLength(1);
  });

  it("without a stop, what is chosen goes to the pick screen", async () => {
    serve();
    library.mockResolvedValue({ canceled: false, assets: [asset] } as never);
    await renderApp(<AddSheet tripId={TRIP_ID} travelerCount={4} />);
    await press(/^Elegir fotos y vídeos/);
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos/elegir`);
    });
    expect(peekPickedPhotos(TRIP_ID)).toHaveLength(1);
    expect(await listUploads(ME)).toHaveLength(0);
  });

  it("«Escribir un recuerdo» opens a new memory with the stop", async () => {
    serve();
    await renderApp(
      <AddSheet tripId={TRIP_ID} dayNumber={2} stopId={STOP_FUSHIMI} travelerCount={4} />,
    );
    await press(/^Escribir un recuerdo/);
    expect(mockRouter.replace).toHaveBeenCalledWith(
      `/viajes/${TRIP_ID}/diario/nuevo?dayNumber=2&stopId=${STOP_FUSHIMI}`,
    );
  });

  it("says so when the camera permission is denied", async () => {
    serve();
    permission.mockResolvedValue({ granted: false } as never);
    await renderApp(<AddSheet tripId={TRIP_ID} travelerCount={null} />);
    await press(/^Hacer foto/);
    expect(await screen.findByText(/No tenemos permiso para usar la cámara/)).toBeTruthy();
    expect(camera).not.toHaveBeenCalled();
  });
});

describe("AddButton", () => {
  it("opens the sheet of the trip", async () => {
    serve();
    await renderApp(<AddButton tripId={TRIP_ID} />);
    await press("Añadir fotos o un recuerdo");
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/anadir`);
  });

  it("is not there for someone who cannot add", async () => {
    serve("viewer");
    const { client } = await renderApp(<AddButton tripId={TRIP_ID} />);
    // Con el viaje ya cargado: antes no hay botón para nadie.
    await waitFor(() => {
      expect(
        client
          .getQueryCache()
          .findAll()
          .some((query) => query.state.data !== undefined),
      ).toBe(true);
    });
    expect(screen.queryByRole("button")).toBeNull();
  });
});
