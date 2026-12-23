import { fireEvent, screen } from "@testing-library/react-native";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import type { Booking } from "./api";
import { BookingDetailScreen } from "./BookingDetailScreen";
import {
  bookingFixture,
  FLIGHT_ID,
  IMAGE_FILE_ID,
  renderApp,
  TRIP_ID,
  tripFixture,
} from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("expo-file-system", () => ({
  Paths: { cache: { uri: "file:///cache/" } },
  File: { downloadFileAsync: jest.fn() },
}));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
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
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
});

const base = `/v1/viajes/${TRIP_ID}`;

function serve(
  booking: Booking,
  role: "organizer" | "traveler" | "spender" | "viewer" = "organizer",
) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/reservas/${FLIGHT_ID}`]: () => reply(200, booking),
  });
}

describe("BookingDetailScreen", () => {
  it("enseña la reserva: fecha, localizador, precio y notas", async () => {
    serve(bookingFixture());
    await renderApp(<BookingDetailScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    expect(await screen.findByText("Vuelo Madrid → Osaka")).toBeTruthy();
    expect(screen.getByText("Lun 14 oct · 07:40")).toBeTruthy();
    expect(screen.getByText("X9K2LM")).toBeTruthy();
    expect(screen.getByText("612,00 €")).toBeTruthy();
    expect(screen.getByText("Terminal 4")).toBeTruthy();
    expect(screen.getByText("Para todo el grupo")).toBeTruthy();
    // Sin código no hay «Ver QR».
    expect(screen.queryByRole("button", { name: "Ver QR" })).toBeNull();
    // «Abrir en la web del proveedor» del boceto no es de esta fase.
    expect(screen.queryByText(/web del proveedor/)).toBeNull();
  });

  it("con un QR, «Ver QR» abre el código", async () => {
    serve(bookingFixture({ code: { text: "ABC", format: "qr" } }));
    await renderApp(<BookingDetailScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ver QR" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/reserva/${FLIGHT_ID}/codigo`);
  });

  it("un alojamiento enseña la entrada y la salida", async () => {
    serve(
      bookingFixture({
        kind: "lodging",
        endDate: "2030-10-17",
        startTime: "15:00",
        endTime: "11:00",
      }),
    );
    await renderApp(<BookingDetailScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    expect(await screen.findByText("Lun 14 oct · 15:00 – Jue 17 oct · 11:00")).toBeTruthy();
  });

  it("enseña las imágenes adjuntas con la sesión", async () => {
    serve(
      bookingFixture({
        files: [{ id: IMAGE_FILE_ID, contentType: "image/jpeg", size: 1000, position: 0 }],
      }),
    );
    await renderApp(<BookingDetailScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    const image = await screen.findByTestId(`booking-file-${IMAGE_FILE_ID}`);
    expect(image.props.source).toEqual({
      uri: `http://api.test${base}/reservas/${FLIGHT_ID}/ficheros/${IMAGE_FILE_ID}`,
      headers: { Authorization: "Bearer access-1" },
    });
  });

  it("una reserva del grupo de otra persona no tiene «Editar» para quien solo gasta", async () => {
    serve(bookingFixture({ mine: false, createdBy: { name: "Ana" } }), "spender");
    await renderApp(<BookingDetailScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    await screen.findByText("Vuelo Madrid → Osaka");
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    expect(screen.getByText("Añadida por Ana")).toBeTruthy();
  });

  it("el organizador edita las del grupo", async () => {
    serve(bookingFixture({ mine: false, createdBy: { name: "Ana" } }));
    await renderApp(<BookingDetailScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Editar" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/reserva/${FLIGHT_ID}/editar`);
  });

  it("quien solo ve el viaje edita su reserva privada", async () => {
    serve(bookingFixture({ visibility: "private", mine: true }), "viewer");
    await renderApp(<BookingDetailScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    expect(await screen.findByRole("button", { name: "Editar" })).toBeTruthy();
    expect(screen.getByText("Solo para ti")).toBeTruthy();
  });

  it("si la reserva ya no existe, lo dice", async () => {
    installFakeApi({ [`GET ${base}`]: () => reply(200, tripFixture()) });
    await renderApp(<BookingDetailScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    expect(await screen.findByText("Esta reserva ya no está en la Cartera.")).toBeTruthy();
  });
});
