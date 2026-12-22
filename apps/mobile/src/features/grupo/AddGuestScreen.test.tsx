import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { AddGuestScreen } from "./AddGuestScreen";
import {
  ana,
  invitationsFixture,
  luis,
  me,
  renderApp,
  travelersFixture,
  TRIP_ID,
  tripFixture,
} from "./testing";
import type { Traveler } from "./api";
import { TravelersScreen } from "./TravelersScreen";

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

beforeEach(() => {
  jest.clearAllMocks();
});

const base = `/v1/viajes/${TRIP_ID}`;
const addRoute = `POST ${base}/viajeros/sin-cuenta`;

/** Servidor con estado: añadir a alguien lo deja en la lista de viajeros. */
function serve() {
  const members: Traveler[] = [me, ana];
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture()),
    [`GET ${base}/viajeros`]: () => reply(200, travelersFixture({ members: [...members] })),
    [`GET ${base}/invitaciones`]: () => reply(200, invitationsFixture()),
    [addRoute]: () => {
      members.push(luis);
      return reply(201, luis);
    },
  });
}

describe("AddGuestScreen", () => {
  it("with an empty name shows the error on the field and adds nobody", async () => {
    const calls = serve();
    await renderApp(<AddGuestScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir al viaje" }));
    expect(await screen.findByText("Escribe su nombre.")).toBeTruthy();
    expect(calls.some((c) => c.key === addRoute)).toBe(false);
  });

  it("adds «Luis», goes back to the list and the list shows «Luis · Sin cuenta»", async () => {
    const calls = serve();
    // La lista sigue montada debajo, como en la pila de navegación.
    await renderApp(
      <>
        <TravelersScreen tripId={TRIP_ID} />
        <AddGuestScreen tripId={TRIP_ID} />
      </>,
    );
    expect(await screen.findByText("Tú · Juanma Herrera")).toBeTruthy();
    expect(screen.queryByText("Luis · Sin cuenta")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Nombre"), "Luis");
    await fireEvent.press(screen.getByRole("button", { name: "Añadir a Luis al viaje" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(calls.find((c) => c.key === addRoute)?.body).toEqual({ name: "Luis" });
    expect(await screen.findByText("Luis · Sin cuenta")).toBeTruthy();
  });

  it("sends the optional contact when it is filled in", async () => {
    const calls = serve();
    await renderApp(<AddGuestScreen tripId={TRIP_ID} />);
    await fireEvent.changeText(await screen.findByLabelText("Nombre"), "Luis");
    await fireEvent.changeText(
      screen.getByLabelText("Correo o teléfono (opcional)"),
      " luis@correo.com ",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Añadir a Luis al viaje" }));
    await waitFor(() => {
      expect(calls.find((c) => c.key === addRoute)?.body).toEqual({
        name: "Luis",
        contact: "luis@correo.com",
      });
    });
  });
});
