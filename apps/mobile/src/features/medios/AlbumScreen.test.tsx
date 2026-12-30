import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { apiError, installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { fileCache } from "../sinconexion";
import { tripQueryKey } from "../viajes";
import { diskFiles, resetDisk, setNetwork } from "../../lib/offlineTesting";
import type { Photo } from "./api";
import type { TripVideo } from "./stopMedia";
import { peekPickedPhotos } from "./pickedPhotos";
import { AlbumScreen } from "./AlbumScreen";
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
  videoFixture,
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
  videos: TripVideo[] = [],
) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/fotos`]: () => reply(200, { photos, nextCursor: null }),
    [`GET ${base}/videos`]: () => reply(200, { videos, nextCursor: null }),
    [`PATCH ${base}/videos/${photoId(900)}`]: () => reply(200, videoFixture()),
    [`PATCH ${base}/fotos/${photoId(13)}`]: () =>
      reply(200, photoFixture({ id: photoId(13), dayNumber: 2, stopId: STOP_FUSHIMI })),
  });
}

describe("AlbumScreen", () => {
  it("«Fotos del viaje»: one group per day with its photos and videos, and «Sin día»", async () => {
    serve(albumFixture(), "organizer", [videoFixture({ takenAt: "2030-10-15T08:00" })]);
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    expect(await screen.findByRole("header", { name: "Fotos del viaje" })).toBeTruthy();
    expect(screen.getByText("Kioto · 14–17 oct")).toBeTruthy();
    expect(await screen.findByText("Día 1 · 14 oct")).toBeTruthy();
    // Los vídeos llegan por su lista.
    expect(await screen.findByText("Ver las 7")).toBeTruthy();
    expect(screen.getByText("Ver las 5")).toBeTruthy();
    expect(screen.getByText("Día 2 · 15 oct")).toBeTruthy();
    expect(screen.getByText("Ver las 7")).toBeTruthy();
    expect(screen.getByText("Sin día · 3")).toBeTruthy();
    // El vídeo, el primero del día 2, con su duración.
    expect(screen.getByRole("button", { name: "Vídeo 6" })).toBeTruthy();
    expect(screen.getByText("0:24")).toBeTruthy();
    expect(screen.getByText("Las verán los 4 viajeros")).toBeTruthy();
    expect(screen.queryByText("Solo tú")).toBeNull();
  });

  it("a private photo or video carries «Solo tú»", async () => {
    serve([photoFixture({ id: photoId(1), private: true, mine: true })], "organizer", [
      videoFixture({ private: true, mine: true, dayNumber: 1 }),
    ]);
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    expect(await screen.findByRole("button", { name: "Foto 1, Solo tú" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Vídeo 2, Solo tú" })).toBeTruthy();
    expect(screen.getAllByText("Solo tú")).toHaveLength(2);
  });

  it("a video opens in the viewer, like a photo", async () => {
    serve([], "organizer", [videoFixture()]);
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Vídeo 1" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos/${photoId(900)}`);
  });

  it("the day title, with «Ver las N», opens the grid of the day", async () => {
    serve(albumFixture());
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Día 2 · 15 oct, Ver las 6" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos/dia/2`);
  });

  it("«Sin día»: select two and «Colocar 2 en…» moves both", async () => {
    const calls = serve([], "organizer", [videoFixture({ dayNumber: null, stopId: null })]);
    const photos = serve(albumFixture(), "organizer", [
      videoFixture({ dayNumber: null, stopId: null, takenAt: null }),
    ]);
    expect(calls).toEqual([]);
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Seleccionar" }));
    expect(screen.getByRole("button", { name: "Colocar 0 en…" })).toBeDisabled();
    // Foto 12 es la primera sin día por fecha; el vídeo va sin fecha, al final.
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Foto 12" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "Vídeo 15" }));
    await fireEvent.press(screen.getByRole("button", { name: "Colocar 2 en…" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Día 3 · 16 oct" }));
    await fireEvent.press(screen.getByRole("button", { name: "Mover aquí" }));
    await waitFor(() => {
      expect(
        photos.filter((call) => call.key.startsWith("PATCH")).map((call) => call.body),
      ).toEqual([
        { dayNumber: 3, stopId: null },
        { dayNumber: 3, stopId: null },
      ]);
    });
    expect(await screen.findByRole("button", { name: "Seleccionar" })).toBeTruthy();
  });

  it("the thumbnails come from the API with the session header", async () => {
    // Con datos móviles no se guardan en el móvil.
    await setNetwork({ online: true, wifi: false });
    serve(albumFixture());
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    const thumb = await screen.findByTestId(`photo-thumb-${photoId(2)}`);
    expect(thumb.props.source).toEqual({
      uri: `http://api.test${base}/fotos/${photoId(2)}/miniatura`,
      headers: { Authorization: "Bearer access-1" },
    });
  });

  it("with wifi, the thumbnails are kept on the phone of the account", async () => {
    serve([photoFixture({ id: photoId(2) })]);
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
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
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    const thumb = await screen.findByTestId(`photo-thumb-${photoId(2)}`);
    expect(thumb.props.source).toEqual({ uri: kept });
    expect(screen.queryByTestId(`photo-thumb-${photoId(3)}`)).toBeNull();
  });

  it("offline, «Añadir» stays on: they are queued", async () => {
    serve(albumFixture());
    await setNetwork({ online: false });
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    const add = await screen.findByRole("button", { name: "Añadir" });
    expect(add).toBeEnabled();
    await fireEvent.press(add);
    expect(library).toHaveBeenCalled();
  });

  it("shows the upload queue banner, which opens the queue", async () => {
    serve(albumFixture());
    await enqueuePhotos(2);
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Subiendo 0 de 2. Ver" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/subidas`);
  });

  it("a thumbnail opens the viewer", async () => {
    serve(albumFixture());
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Foto 2" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos/${photoId(2)}`);
  });

  it("offline, «Colocar N en…» is disabled with its reason", async () => {
    serve(albumFixture());
    await setNetwork({ online: false });
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Seleccionar" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "Foto 12" }));
    expect(screen.getByRole("button", { name: "Colocar 1 en…" })).toBeDisabled();
    expect(screen.getByText("Necesita conexión")).toBeTruthy();
  });

  it("«Seleccionar» only shows when you can move one of the photos «Sin día»", async () => {
    // Un viajero solo recoloca las suyas, y ninguna de las tres sin ubicación lo es.
    serve(albumFixture(), "traveler");
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    expect(await screen.findByText("Sin día · 3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Seleccionar" })).toBeNull();
  });

  it("«Añadir» opens the gallery and takes the chosen photos to «Elegir fotos»", async () => {
    serve(albumFixture());
    const asset = { uri: "file:///a.jpg", width: 4032, height: 3024 };
    library.mockResolvedValueOnce({ canceled: false, assets: [asset] } as never);
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir" }));
    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaTypes: ["images", "videos"],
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
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir" }));
    await waitFor(() => {
      expect(library).toHaveBeenCalled();
    });
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("a viewer («Solo ver») does not see «Añadir»", async () => {
    serve(albumFixture(), "viewer");
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    expect(await screen.findByText("Día 1 · 14 oct")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Añadir" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Seleccionar" })).toBeNull();
  });

  it("«Solo gastos» can add photos", async () => {
    serve([], "spender");
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    expect(await screen.findByRole("button", { name: "Añadir" })).toBeTruthy();
  });

  it("without photos it says so", async () => {
    serve([]);
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    expect(await screen.findByText("Aún no hay fotos")).toBeTruthy();
    expect(screen.queryByText(/Sin día/)).toBeNull();
  });

  it("offline with nothing cached it does not say there are no photos", async () => {
    serve([]);
    onlineManager.setOnline(false);
    try {
      await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />, (client) => {
        client.setQueryData(tripQueryKey(TRIP_ID), tripFixture());
      });
      expect(await screen.findByRole("header", { name: "Fotos del viaje" })).toBeTruthy();
      expect(await screen.findByRole("button", { name: "Añadir" })).toBeTruthy();
      expect(screen.queryByText("Aún no hay fotos")).toBeNull();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("if the album fails it offers to retry", async () => {
    installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/fotos`]: () => apiError(500, "INTERNAL_ERROR"),
      [`GET ${base}/videos`]: () => reply(200, { videos: [], nextCursor: null }),
    });
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    expect(await screen.findByText("No pudimos cargar las fotos.")).toBeTruthy();
    expect(screen.queryByText("Aún no hay fotos")).toBeNull();
  });

  it("asks for every page of the album", async () => {
    const calls = installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/videos`]: () => reply(200, { videos: [], nextCursor: null }),
      [`GET ${base}/fotos`]: () =>
        calls.filter((call) => call.key === `GET ${base}/fotos`).length === 1
          ? reply(200, { photos: [photoFixture({ id: photoId(1) })], nextCursor: "c2" })
          : reply(200, { photos: [photoFixture({ id: photoId(2) })], nextCursor: null }),
    });
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    expect(await screen.findByText("Ver las 2")).toBeTruthy();
    expect(
      calls.filter((call) => call.key === `GET ${base}/fotos`).map((call) => call.search),
    ).toEqual(["?limit=200", "?limit=200&cursor=c2"]);
  });
});

describe("AlbumScreen · botones", () => {
  it("«Colocar 0 en…» dice que hay que elegir", async () => {
    serve(albumFixture());
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Seleccionar" }));
    expect(screen.getByText("Elige al menos una")).toBeTruthy();
  });

  it("si la galería falla, «Añadir» lo dice y se puede reintentar", async () => {
    serve(albumFixture());
    library.mockRejectedValueOnce(new Error("sin permiso"));
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir" }));
    expect(await screen.findByText("No pudimos abrir la galería.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Añadir" })).toBeEnabled();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("con la galería abierta, «Añadir» no se vuelve a pulsar", async () => {
    serve(albumFixture());
    let close: () => void = () => undefined;
    library.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          close = () => {
            resolve({ canceled: true, assets: null } as never);
          };
        }),
    );
    await renderApp(<AlbumScreen tripId={TRIP_ID} travelerCount={4} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir" }));
    expect(screen.getByRole("button", { name: "Añadir" })).toBeDisabled();
    await act(() => {
      close();
    });
    expect(screen.getByRole("button", { name: "Añadir" })).toBeEnabled();
  });
});
