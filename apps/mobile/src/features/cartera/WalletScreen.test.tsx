import { Text } from "react-native";
import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { bookingsFixture, FLIGHT_ID, renderApp, TEA_ID, TRIP_ID, tripFixture } from "./testing";
import { WalletScreen } from "./WalletScreen";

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
});

const base = `/v1/viajes/${TRIP_ID}`;

function serve(bookings = bookingsFixture(), trip = tripFixture()) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, trip),
    [`GET ${base}/reservas`]: () => reply(200, { bookings }),
  });
}

describe("WalletScreen", () => {
  it("agrupa las reservas por su fecha de inicio", async () => {
    serve();
    await renderApp(<WalletScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Vuelo Madrid → Osaka")).toBeTruthy();
    expect(screen.getByText("Cartera")).toBeTruthy();
    expect(screen.getByText("Disponibles sin conexión")).toBeTruthy();
    const monday = screen.getByText("Lun 14 oct");
    const tuesday = screen.getByText("Mar 15 oct");
    expect(monday).toBeTruthy();
    expect(tuesday).toBeTruthy();
    // El orden de la pantalla: lunes con vuelo y hotel, martes con la ceremonia.
    const texts = screen
      .getAllByText(/^(Lun 14 oct|Mar 15 oct|Vuelo Madrid → Osaka|Hotel Gion|Ceremonia del té)$/)
      .map((node) => node.props.children as string);
    expect(texts).toEqual([
      "Lun 14 oct",
      "Vuelo Madrid → Osaka",
      "Hotel Gion",
      "Mar 15 oct",
      "Ceremonia del té",
    ]);
    expect(screen.getByText("07:40 · Localizador X9K2LM")).toBeTruthy();
  });

  it("un alojamiento sale una vez, en su primer día, con el rango «14–17 oct»", async () => {
    serve();
    await renderApp(<WalletScreen tripId={TRIP_ID} />);
    await screen.findByText("Hotel Gion");
    expect(screen.getAllByText("Hotel Gion")).toHaveLength(1);
    expect(screen.getAllByText(/14–17 oct/)).toHaveLength(1);
    expect(screen.getByText("14–17 oct · Localizador HK4F2Q")).toBeTruthy();
  });

  it("«Ver» abre el detalle y «Ver QR» el código", async () => {
    serve();
    await renderApp(<WalletScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ver Vuelo Madrid → Osaka" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/reserva/${FLIGHT_ID}`);
    await fireEvent.press(screen.getByRole("button", { name: "Ver QR Ceremonia del té" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/reserva/${TEA_ID}/codigo`);
  });

  it("«Añadir reserva» abre el formulario, también a quien solo ve el viaje", async () => {
    serve(bookingsFixture(), tripFixture({ myRole: "viewer" }));
    await renderApp(<WalletScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir reserva" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/reserva/nueva`);
  });

  it("sin red, «Añadir reserva» está desactivado y dice por qué", async () => {
    serve();
    await setNetwork({ online: false });
    await renderApp(<WalletScreen tripId={TRIP_ID} />);
    const add = await screen.findByRole("button", { name: "Añadir reserva" });
    expect(add.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText("Necesita conexión")).toBeTruthy();
    await fireEvent.press(add);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("sin reservas enseña el estado vacío con «Añadir reserva»", async () => {
    serve([]);
    await renderApp(<WalletScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Aún no hay reservas")).toBeTruthy();
    expect(screen.queryByText("Disponibles sin conexión")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Añadir reserva" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/reserva/nueva`);
  });

  it("no pinta el correo de reservas ni «Copiar» (son de otra fase)", async () => {
    serve();
    await renderApp(<WalletScreen tripId={TRIP_ID} />);
    await screen.findByText("Hotel Gion");
    expect(screen.queryByText(/@traveltrovel\.app/)).toBeNull();
    expect(screen.queryByText("Copiar")).toBeNull();
  });

  it("si la lista falla, lo dice y deja reintentar", async () => {
    installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/reservas`]: () => reply(500, { error: { code: "INTERNAL", message: "" } }),
    });
    await renderApp(<WalletScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("No pudimos cargar las reservas.")).toBeTruthy();
    expect(screen.getByText("Reintentar")).toBeTruthy();
  });
});

describe("WalletScreen · «Añadir»", () => {
  it("shows in its header the button that the route hands in", async () => {
    serve();
    await renderApp(<WalletScreen tripId={TRIP_ID} addButton={<Text>anadir-aqui</Text>} />);
    expect(await screen.findByText("anadir-aqui")).toBeTruthy();
  });
});
