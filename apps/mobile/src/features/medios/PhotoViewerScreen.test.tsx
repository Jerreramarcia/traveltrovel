import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Dimensions } from "react-native";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { PhotoViewerScreen } from "./PhotoViewerScreen";
import { albumFixture, photoId, renderApp, STOP_GION, TRIP_ID, tripFixture } from "./testing";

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

function serve(role: "organizer" | "traveler" | "spender" | "viewer" = "organizer") {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/fotos`]: () => reply(200, { photos: albumFixture(), nextCursor: null }),
    [`DELETE ${base}/fotos/${photoId(3)}`]: () => reply(204),
  });
}

describe("PhotoViewerScreen", () => {
  it("offline, «Borrar» is disabled with its reason", async () => {
    serve();
    await setNetwork({ online: false });
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    const trash = await screen.findByRole("button", { name: "Borrar" });
    expect(trash.props.accessibilityState).toMatchObject({ disabled: true });
    expect(trash.props.accessibilityHint).toBe("Necesita conexión");
    await fireEvent.press(trash);
    expect(screen.queryByText("¿Borrar esta foto?")).toBeNull();
  });

  it("shows «3 / 14», the day, the stop and who took it", async () => {
    serve();
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    expect(await screen.findByText("3 / 14 · Día 1")).toBeTruthy();
    expect(screen.getByText("Gion")).toBeTruthy();
    expect(screen.getByText("Foto de Marta")).toBeTruthy();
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
    await fireEvent.press(await screen.findByRole("button", { name: "Borrar" }));
    await fireEvent.press(screen.getByRole("button", { name: "Borrar foto" }));
    await waitFor(() => {
      expect(calls.some((call) => call.key === `DELETE ${base}/fotos/${photoId(3)}`)).toBe(true);
    });
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
  });

  it("a traveler can only delete the photos they uploaded", async () => {
    serve("traveler");
    await renderApp(<PhotoViewerScreen tripId={TRIP_ID} photoId={photoId(3)} />);
    expect(await screen.findByText("3 / 14 · Día 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Borrar" })).toBeNull();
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
});
