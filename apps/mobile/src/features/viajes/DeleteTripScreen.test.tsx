import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { DeleteTripScreen } from "./DeleteTripScreen";
import { renderApp, TRIP_ID, tripFixture } from "./testing";
import { TripDeletedScreen } from "./TripDeletedScreen";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

const trip = `GET /v1/viajes/${TRIP_ID}`;
const remove = () => screen.getByRole("button", { name: "Eliminar viaje" });
const isDisabled = (el: unknown) =>
  (el as { props: { accessibilityState: { disabled: boolean } } }).props.accessibilityState
    .disabled;

describe("DeleteTripScreen", () => {
  it("requires ticking «Entiendo que no se puede recuperar» before deleting", async () => {
    const calls = installFakeApi({
      [trip]: () => reply(200, tripFixture()),
      [`DELETE /v1/viajes/${TRIP_ID}`]: () => reply(204),
    });
    await renderApp(<DeleteTripScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("¿Eliminar «Kioto»?")).toBeTruthy();
    expect(isDisabled(remove())).toBe(true);
    expect(screen.getByText("Marca la casilla para eliminarlo")).toBeTruthy();
    await fireEvent.press(remove());
    expect(calls.some((c) => c.key.startsWith("DELETE"))).toBe(false);

    await fireEvent.press(
      screen.getByRole("checkbox", { name: "Entiendo que no se puede recuperar." }),
    );
    expect(isDisabled(remove())).toBe(false);
    await fireEvent.press(remove());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith({
        pathname: "/viajes/eliminado",
        params: { name: "Kioto" },
      });
    });
    expect(mockRouter.dismissAll).toHaveBeenCalled();
  });

  it("suggests archiving instead", async () => {
    installFakeApi({ [trip]: () => reply(200, tripFixture()) });
    await renderApp(<DeleteTripScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Archívalo" }));
    expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/archivar`);
  });

  it("shows an error and keeps the screen when deleting fails", async () => {
    installFakeApi({
      [trip]: () => reply(200, tripFixture()),
      [`DELETE /v1/viajes/${TRIP_ID}`]: () => reply(503, { error: { code: "X", message: "" } }),
    });
    await renderApp(<DeleteTripScreen tripId={TRIP_ID} />);
    await fireEvent.press(
      await screen.findByRole("checkbox", { name: "Entiendo que no se puede recuperar." }),
    );
    await fireEvent.press(remove());
    expect(await screen.findByText(/No hemos podido eliminar el viaje/)).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});

describe("TripDeletedScreen", () => {
  it("confirms the deletion and goes to Mis viajes", async () => {
    await renderApp(<TripDeletedScreen name="Kioto" />);
    expect(screen.getByText("Viaje eliminado")).toBeTruthy();
    expect(screen.getByText("Kioto se ha borrado.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ir a Mis viajes" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-viajes");
  });
});
