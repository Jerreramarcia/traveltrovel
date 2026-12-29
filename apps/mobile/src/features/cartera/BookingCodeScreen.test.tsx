import { screen, waitFor } from "@testing-library/react-native";
import * as Brightness from "expo-brightness";
import { File } from "expo-file-system";
import { Platform } from "react-native";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import type { Booking } from "./api";
import { BookingCodeScreen } from "./BookingCodeScreen";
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
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

const getBrightness = jest.mocked(Brightness.getBrightnessAsync);
const setBrightness = jest.mocked(Brightness.setBrightnessAsync);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  getBrightness.mockResolvedValue(0.3);
});

const base = `/v1/viajes/${TRIP_ID}`;
const imageFile = { id: IMAGE_FILE_ID, contentType: "image/jpeg" as const, size: 1, position: 0 };

function serve(booking: Booking) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture()),
    [`GET ${base}/reservas/${FLIGHT_ID}`]: () => reply(200, booking),
  });
}

describe("BookingCodeScreen", () => {
  it("dibuja un QR a partir de su texto, no la imagen", async () => {
    serve(bookingFixture({ code: { text: "QR-123", format: "qr" }, files: [imageFile] }));
    await renderApp(<BookingCodeScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    expect(await screen.findByText("Tu código QR")).toBeTruthy();
    expect(
      screen.getByText("Sube el brillo para que se lea mejor. Funciona sin conexión."),
    ).toBeTruthy();
    expect(screen.getByTestId("booking-qr")).toBeTruthy();
    expect(screen.queryByTestId("booking-code-image")).toBeNull();
    expect(screen.getByText("X9K2LM · Vuelo Madrid → Osaka")).toBeTruthy();
  });

  it("un PDF417 enseña la imagen adjunta ampliada", async () => {
    // Sin guardar en el móvil, se ve desde la API con la sesión.
    jest.mocked(File.downloadFileAsync).mockRejectedValueOnce(new Error("no se pudo guardar"));
    serve(bookingFixture({ code: { text: "M1PEREZ", format: "pdf417" }, files: [imageFile] }));
    await renderApp(<BookingCodeScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    const image = await screen.findByTestId("booking-code-image");
    expect(image.props.source).toEqual({
      uri: `http://api.test${base}/reservas/${FLIGHT_ID}/ficheros/${IMAGE_FILE_ID}`,
      headers: { Authorization: "Bearer access-1" },
    });
    expect(screen.getByText("Tu código")).toBeTruthy();
    expect(screen.queryByTestId("booking-qr")).toBeNull();
  });

  it("sin imagen, un código que no es QR enseña su texto", async () => {
    serve(bookingFixture({ code: { text: "AZTEC-9", format: "aztec" } }));
    await renderApp(<BookingCodeScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    expect(await screen.findByText("AZTEC-9")).toBeTruthy();
  });

  it("sube el brillo al entrar y lo deja como estaba al salir", async () => {
    serve(bookingFixture({ code: { text: "QR-123", format: "qr" } }));
    const view = await renderApp(<BookingCodeScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    await screen.findByTestId("booking-qr");
    await waitFor(() => {
      expect(setBrightness).toHaveBeenCalledWith(1);
    });
    await view.unmount();
    await waitFor(() => {
      expect(setBrightness).toHaveBeenLastCalledWith(0.3);
    });
  });

  describe("en Android", () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, "OS", "android");
    });
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it("sube el brillo al entrar y al salir vuelve al del sistema (el automático incluido)", async () => {
      serve(bookingFixture({ code: { text: "QR-123", format: "qr" } }));
      const view = await renderApp(<BookingCodeScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
      await screen.findByTestId("booking-qr");
      await waitFor(() => {
        expect(setBrightness).toHaveBeenCalledWith(1);
      });
      expect(Brightness.restoreSystemBrightnessAsync).not.toHaveBeenCalled();
      await view.unmount();
      await waitFor(() => {
        expect(Brightness.restoreSystemBrightnessAsync).toHaveBeenCalledTimes(1);
      });
      // No fija el valor de antes: en Android ese valor apagaría el brillo automático.
      expect(setBrightness).not.toHaveBeenCalledWith(0.3);
    });

    it("si el móvil no deja cambiar el brillo, el código se ve igual", async () => {
      getBrightness.mockRejectedValue(new Error("sin permiso"));
      serve(bookingFixture({ code: { text: "QR-123", format: "qr" } }));
      const view = await renderApp(<BookingCodeScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
      expect(await screen.findByTestId("booking-qr")).toBeTruthy();
      await view.unmount();
      expect(Brightness.restoreSystemBrightnessAsync).not.toHaveBeenCalled();
    });
  });
});
