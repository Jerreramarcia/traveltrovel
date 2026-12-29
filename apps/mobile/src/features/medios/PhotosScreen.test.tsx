import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { apiError, installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { fileCache } from "../sinconexion";
import { diskFiles, resetDisk, setNetwork } from "../../lib/offlineTesting";
import type { Photo } from "./api";
import { peekPickedPhotos } from "./pickedPhotos";
import { PhotosScreen } from "./PhotosScreen";
import { enqueuePhotos } from "./queue/testing";
import { forgetUploadsMemory } from "./queue/uploadQueue";
import { photoThumbKey } from "./usePhotos";
import {
  albumFixture,
  photoFixture,
  photoId,
  renderApp,
  STOP_FUSHIMI,
  TRIP_ID,
  tripFixture,
} from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

const library = jest.mocked(ImagePicker.launchImageLibraryAsync);

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  resetDisk();
  await setNetwork({ online: true });
  forgetUploadsMemory();
  await jest
    .requireMock<{ Storage: { clear(): Promise<void> } }>("expo-sqlite/kv-store")
    .Storage.clear();
});

const PROFILE = sessionFixture().user.id;

const base = `/v1/viajes/${TRIP_ID}`;

function serve(
  photos: Photo[],
  role: "organizer" | "traveler" | "spender" | "viewer" = "organizer",
) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/fotos`]: () => reply(200, { photos, nextCursor: null }),
    [`PATCH ${base}/fotos/${photoId(12)}`]: () =>
      reply(200, photoFixture({ id: photoId(12), dayNumber: 2, stopId: STOP_FUSHIMI })),
  });
}

describe("PhotosScreen", () => {
  it("groups by day with its main stop, counts what is placed and «Sin ubicación»", async () => {
    serve(albumFixture());
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("14 fotos añadidas")).toBeTruthy();
    expect(screen.getByText("11 colocadas")).toBeTruthy();
    expect(screen.getByText("Día 1 · 14 oct · Gion")).toBeTruthy();
    expect(screen.getByText("5 fotos")).toBeTruthy();
    expect(screen.getByText("Día 2 · 15 oct · Fushimi Inari")).toBeTruthy();
    expect(screen.getByText("6 fotos")).toBeTruthy();
    expect(screen.getByText("Sin ubicación")).toBeTruthy();
    expect(screen.getByText("3 fotos")).toBeTruthy();
    // Cuatro miniaturas por día; la cuarta dice cuántas más hay.
    expect(screen.getByText("+1")).toBeTruthy();
    expect(screen.getByText("+2")).toBeTruthy();
    // Piezas de otras fases del boceto.
    expect(screen.queryByText("Google Fotos")).toBeNull();
    expect(screen.queryByText("iCloud")).toBeNull();
    expect(screen.queryByText(/ubicación exacta/)).toBeNull();
    expect(screen.queryByText("Revisar paradas")).toBeNull();
  });

  it("the thumbnails come from the API with the session header", async () => {
    // Con datos móviles no se guardan en el móvil.
    await setNetwork({ online: true, wifi: false });
    serve(albumFixture());
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    const thumb = await screen.findByTestId(`photo-thumb-${photoId(2)}`);
    expect(thumb.props.source).toEqual({
      uri: `http://api.test${base}/fotos/${photoId(2)}/miniatura`,
      headers: { Authorization: "Bearer access-1" },
    });
  });

  it("with wifi, the thumbnails are kept on the phone of the account", async () => {
    serve([photoFixture({ id: photoId(2) })]);
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    await waitFor(() => {
      expect(diskFiles()).toEqual([
        `file:///document/files/${PROFILE}/trips/${TRIP_ID}/photos/${photoId(2)}-thumb.jpg`,
      ]);
    });
  });

  it("offline, kept thumbnails come from the phone and the rest show the placeholder", async () => {
    serve([photoFixture({ id: photoId(2) }), photoFixture({ id: photoId(3) })]);
    const kept = await fileCache.get(PROFILE, photoThumbKey(TRIP_ID, photoId(2)), (target) => {
      target.create();
      return Promise.resolve();
    });
    await setNetwork({ online: false });
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    const thumb = await screen.findByTestId(`photo-thumb-${photoId(2)}`);
    expect(thumb.props.source).toEqual({ uri: kept });
    expect(screen.queryByTestId(`photo-thumb-${photoId(3)}`)).toBeNull();
  });

  it("offline, «Añadir fotos» stays on: they are queued", async () => {
    serve(albumFixture());
    await setNetwork({ online: false });
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    const add = await screen.findByRole("button", { name: "Añadir fotos" });
    expect(add).toBeEnabled();
    await fireEvent.press(add);
    expect(library).toHaveBeenCalled();
  });

  it("shows the upload queue banner, which opens the queue", async () => {
    serve(albumFixture());
    await enqueuePhotos(2);
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Subiendo 0 de 2. Ver" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/subidas`);
  });

  it("a thumbnail opens the viewer", async () => {
    serve(albumFixture());
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Foto 2" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos/${photoId(2)}`);
  });

  it("«Colocar» offers every day of the trip and then the stops of that day", async () => {
    const calls = serve(albumFixture());
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Colocar" }));
    const radios = () =>
      screen.getAllByRole("radio").map((radio) => radio.props.accessibilityLabel as string);
    expect(radios()).toEqual([
      "Día 1 · 14 oct",
      "Día 2 · 15 oct",
      "Día 3 · 16 oct",
      "Día 4 · 17 oct",
    ]);
    await fireEvent.press(screen.getByRole("radio", { name: "Día 2 · 15 oct" }));
    // Después de los días, «Sin parada» y las paradas del día elegido.
    expect(radios().slice(4)).toEqual(["Sin parada", "Fushimi Inari"]);
    await fireEvent.press(screen.getByRole("radio", { name: "Fushimi Inari" }));
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(calls.find((call) => call.key === `PATCH ${base}/fotos/${photoId(12)}`)?.body).toEqual(
        { dayNumber: 2, stopId: STOP_FUSHIMI },
      );
    });
  });

  it("offline, «Colocar» is disabled with its reason", async () => {
    serve(albumFixture());
    await setNetwork({ online: false });
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    const place = await screen.findByRole("button", { name: "Colocar" });
    expect(place.props.accessibilityState).toMatchObject({ disabled: true });
    expect(place.props.accessibilityHint).toBe("Necesita conexión");
    await fireEvent.press(place);
    expect(screen.queryByText("Colocar foto")).toBeNull();
  });

  it("«Colocar» only shows when you can move one of the photos «Sin ubicación»", async () => {
    // Un viajero solo recoloca las suyas, y ninguna de las tres sin ubicación lo es.
    serve(albumFixture(), "traveler");
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Sin ubicación")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Colocar" })).toBeNull();
  });

  it("«Añadir fotos» opens the gallery and takes the chosen photos to «Elegir fotos»", async () => {
    serve(albumFixture());
    const asset = { uri: "file:///a.jpg", width: 4032, height: 3024 };
    library.mockResolvedValueOnce({ canceled: false, assets: [asset] } as never);
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir fotos" }));
    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        exif: true,
      }),
    );
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos/elegir`);
    });
    expect(peekPickedPhotos(TRIP_ID)).toEqual([asset]);
  });

  it("cancelling the gallery stays on the album", async () => {
    serve(albumFixture());
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir fotos" }));
    await waitFor(() => {
      expect(library).toHaveBeenCalled();
    });
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("a viewer («Solo ver») does not see «Añadir fotos»", async () => {
    serve(albumFixture(), "viewer");
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("14 fotos añadidas")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Añadir fotos" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Colocar" })).toBeNull();
  });

  it("«Solo gastos» can add photos", async () => {
    serve([], "spender");
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    expect(await screen.findByRole("button", { name: "Añadir fotos" })).toBeTruthy();
  });

  it("without photos it says so", async () => {
    serve([]);
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Aún no hay fotos")).toBeTruthy();
    expect(screen.queryByText("Sin ubicación")).toBeNull();
  });

  it("if the album fails it offers to retry", async () => {
    installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/fotos`]: () => apiError(500, "INTERNAL_ERROR"),
    });
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("No pudimos cargar las fotos.")).toBeTruthy();
  });

  it("asks for every page of the album", async () => {
    const calls = installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/fotos`]: () =>
        calls.filter((call) => call.key === `GET ${base}/fotos`).length === 1
          ? reply(200, { photos: [photoFixture({ id: photoId(1) })], nextCursor: "c2" })
          : reply(200, { photos: [photoFixture({ id: photoId(2) })], nextCursor: null }),
    });
    await renderApp(<PhotosScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("2 fotos añadidas")).toBeTruthy();
    expect(
      calls.filter((call) => call.key === `GET ${base}/fotos`).map((call) => call.search),
    ).toEqual(["?limit=200", "?limit=200&cursor=c2"]);
  });
});
