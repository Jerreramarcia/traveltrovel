import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Asset, getPermissionsAsync } from "expo-media-library";
import { Dimensions } from "react-native";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { PhotoViewerScreen } from "./PhotoViewerScreen";
import {
  albumFixture,
  photoFixture,
  photoId,
  renderApp,
  STOP_FUSHIMI,
  STOP_GION,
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

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
});

const base = `/v1/viajes/${TRIP_ID}`;

/** El álbum en memoria: mover y borrar cambian lo que devuelven las listas. */
function serve(
  role: "organizer" | "traveler" | "spender" | "viewer" = "organizer",
  photos = albumFixture(),
  videos: ReturnType<typeof videoFixture>[] = [],
) {
  const routes: Parameters<typeof installFakeApi>[0] = {
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/fotos`]: () => reply(200, { photos, nextCursor: null }),
    [`GET ${base}/videos`]: () => reply(200, { videos, nextCursor: null }),
  };
  const lists = [
    ["fotos", photos],
    ["videos", videos],
  ] as const;
  for (const [path, list] of lists) {
    for (const one of [...list]) {
      const at = () => list.findIndex((other) => other.id === one.id);
      routes[`DELETE ${base}/${path}/${one.id}`] = () => {
        list.splice(at(), 1);
        return reply(204);
      };
      routes[`PATCH ${base}/${path}/${one.id}`] = () => {
        const moved = { ...one, dayNumber: 3, stopId: null };
        (list as (typeof one)[]).splice(at(), 1, moved);
        return reply(200, moved);
      };
    }
  }
  return installFakeApi(routes);
}

/** Cuatro fotos en Gion, a horas seguidas. */
const four = () =>
  [1, 2, 3, 4].map((n) =>
    photoFixture({ id: photoId(n), takenAt: `2030-10-14T1${String(n)}:00`, mine: true }),
  );

const press = async (name: string) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};

describe("PhotoViewerScreen", () => {
  it("offline, «Borrar» is disabled with its reason", async () => {
    serve();
    await setNetwork({ online: false });
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    const trash = await screen.findByRole("button", { name: "Borrar" });
    expect(trash.props.accessibilityState).toMatchObject({ disabled: true });
    expect(trash.props.accessibilityHint).toBe("Necesita conexión");
    // El motivo también se ve bajo las acciones, no solo en la pista de accesibilidad.
    expect(screen.getByText("Necesita conexión")).toBeTruthy();
    await fireEvent.press(trash);
    expect(screen.queryByText("¿Borrar esta foto?")).toBeNull();
  });

  it("shows «3 / 14», the day, the stop and who took it", async () => {
    serve();
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    expect(await screen.findByText("3 / 14 · Día 1")).toBeTruthy();
    expect(screen.getByText("Gion")).toBeTruthy();
    expect(screen.getByText("Foto de Marta · 14 oct, 10:00")).toBeTruthy();
    expect(screen.getByTestId(`photo-image-${photoId(3)}`).props.source).toEqual({
      uri: `http://api.test${base}/fotos/${photoId(3)}/imagen`,
      headers: { Authorization: "Bearer access-1" },
    });
    expect(screen.queryByText("Denunciar foto")).toBeNull();
  });

  it("a photo of someone who left says so and, without a stop, has no «Ver el lugar»", async () => {
    serve();
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(14)} />);
    expect(await screen.findByText("14 / 14")).toBeTruthy();
    expect(screen.getByText("Foto de alguien que ya no está")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ver el lugar" })).toBeNull();
  });

  it("«Ver el lugar» opens the stop", async () => {
    serve();
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ver el lugar" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/parada/${STOP_GION}`);
  });

  it("swiping goes to the next photo", async () => {
    serve();
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    const pager = await screen.findByTestId("photo-pager");
    const { width } = Dimensions.get("window");
    await fireEvent(pager, "momentumScrollEnd", {
      nativeEvent: { contentOffset: { x: width * 5, y: 0 } },
    });
    expect(screen.getByText("6 / 14 · Día 2")).toBeTruthy();
    expect(screen.getByText("Fushimi Inari")).toBeTruthy();
  });

  it("the organizer can delete anyone's photo", async () => {
    const calls = serve();
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    await press("Borrar");
    await press("Borrar foto");
    await waitFor(() => {
      expect(calls.some((call) => call.key === `DELETE ${base}/fotos/${photoId(3)}`)).toBe(true);
    });
  });

  it("a traveler can only delete the photos they uploaded", async () => {
    serve("traveler");
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    expect(await screen.findByText("3 / 14 · Día 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Borrar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mover" })).toBeNull();
    expect(screen.getByRole("button", { name: "Guardar en el móvil" })).toBeTruthy();
    const pager = screen.getByTestId("photo-pager");
    await fireEvent(pager, "momentumScrollEnd", {
      nativeEvent: { contentOffset: { x: 0, y: 0 } },
    });
    expect(screen.getByText("1 / 14 · Día 1")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Borrar" })).toBeTruthy();
  });

  it("a viewer cannot delete someone else's photo", async () => {
    serve("viewer");
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    expect(await screen.findByText("3 / 14 · Día 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Borrar" })).toBeNull();
  });

  it("moving your photo to day 3, stop-less, sends PATCH and shows it on day 3", async () => {
    const calls = serve("traveler", four());
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(2)} />);
    expect(await screen.findByText("2 / 4 · Día 1")).toBeTruthy();
    await press("Mover");
    expect(screen.getByText("Detectado por la fecha de la foto: día 1")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Día 3 · 16 oct" }));
    await press("Mover aquí");
    // La misma foto, ahora la última.
    expect(await screen.findByText("4 / 4 · Día 3")).toBeTruthy();
    expect(calls.find((call) => call.key === `PATCH ${base}/fotos/${photoId(2)}`)?.body).toEqual({
      dayNumber: 3,
      stopId: null,
    });
    expect(screen.queryByText("Mover a…")).toBeNull();
  });

  it("the sheet lists the stops of the day and «Sin parada»", async () => {
    const calls = serve("organizer", four());
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(2)} />);
    await press("Mover");
    expect(screen.getByRole("radio", { name: "Gion" })).toBeChecked();
    await fireEvent.press(screen.getByRole("radio", { name: "Día 2 · 15 oct" }));
    expect(screen.getByRole("radio", { name: "Sin parada" })).toBeChecked();
    await fireEvent.press(screen.getByRole("radio", { name: "Fushimi Inari" }));
    await press("Mover aquí");
    await waitFor(() => {
      expect(calls.find((call) => call.key.startsWith("PATCH"))?.body).toEqual({
        dayNumber: 2,
        stopId: STOP_FUSHIMI,
      });
    });
  });

  it("a video is one more of the album and moves with updateVideo", async () => {
    const calls = serve("organizer", four(), [videoFixture({ dayNumber: 1, takenAt: null })]);
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(900)} />);
    expect(await screen.findByText("5 / 5 · Día 1")).toBeTruthy();
    expect(screen.getByText("Vídeo de Ana")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ampliar" })).toBeNull();
    await press("Mover");
    await fireEvent.press(screen.getByRole("radio", { name: "Día 3 · 16 oct" }));
    await press("Mover aquí");
    await waitFor(() => {
      expect(calls.some((call) => call.key === `PATCH ${base}/videos/${photoId(900)}`)).toBe(true);
    });
  });

  it("deleting the 2nd of 4 leaves the viewer on the one that was 3rd", async () => {
    serve("organizer", four());
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(2)} />);
    await press("Borrar");
    await press("Borrar foto");
    expect(await screen.findByText("2 / 3 · Día 1")).toBeTruthy();
    expect(screen.getByText("Foto de Marta · 14 oct, 13:00")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("deleting the last one closes the viewer", async () => {
    serve("organizer", four());
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(4)} />);
    await press("Borrar");
    await press("Borrar foto");
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
  });

  it("«Guardar en el móvil» downloads it and saves it", async () => {
    serve("viewer", four());
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(2)} />);
    await press("Guardar en el móvil");
    expect(await screen.findByText("Guardado en tu galería")).toBeTruthy();
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(Asset.create).toHaveBeenCalledWith(`file:///cache/${photoId(2)}.jpg`);
  });

  it("«Guardar en el móvil» without permission says why and does not fail", async () => {
    jest
      .mocked(getPermissionsAsync)
      .mockResolvedValueOnce({ granted: false, canAskAgain: false } as never);
    serve("organizer", four());
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(2)} />);
    await press("Guardar en el móvil");
    expect(await screen.findByText(/falta el permiso/)).toBeTruthy();
    expect(screen.getByText("2 / 4 · Día 1")).toBeTruthy();
  });

  it("double tap zooms in and stops the swipe; «Reducir» undoes it", async () => {
    serve("organizer", four());
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(2)} />);
    const pager = await screen.findByTestId("photo-pager");
    expect(pager.props.scrollEnabled).toBe(true);
    await act(() => {
      fireGestureHandler(getByGestureTestId(`zoom-double-tap-${photoId(2)}`));
    });
    expect(screen.getByRole("button", { name: "Reducir" })).toBeTruthy();
    expect(screen.getByTestId("photo-pager").props.scrollEnabled).toBe(false);
    await press("Reducir");
    expect(screen.getByTestId("photo-pager").props.scrollEnabled).toBe(true);
  });

  it("the button «Ampliar» does the same as the double tap", async () => {
    serve("organizer", four());
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(2)} />);
    await press("Ampliar");
    expect(screen.getByRole("button", { name: "Reducir" })).toBeTruthy();
    expect(screen.getByTestId("photo-pager").props.scrollEnabled).toBe(false);
  });
});

describe("MoveSheet sin red", () => {
  it("«Mover aquí» dice por qué está apagado", async () => {
    serve("organizer", four());
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(2)} />);
    await press("Mover");
    await setNetwork({ online: false });
    expect(screen.getByRole("button", { name: "Mover aquí" })).toBeDisabled();
    // El de la hoja y el de las acciones del visor, debajo.
    expect(screen.getAllByText("Necesita conexión")).toHaveLength(2);
  });
});
