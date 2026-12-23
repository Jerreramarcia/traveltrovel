import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import "../../lib/i18n";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { ScanReceiptScreen } from "./ScanReceiptScreen";
import { renderApp, TRIP_ID, tripFixture } from "./testing";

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

const camera = jest.mocked(ImagePicker.launchCameraAsync);
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const cameraPermission = jest.mocked(ImagePicker.requestCameraPermissionsAsync);

const photo = {
  canceled: false,
  assets: [{ uri: "file:///foto.jpg", width: 4000, height: 3000 }],
} as ImagePicker.ImagePickerResult;

beforeEach(() => {
  jest.clearAllMocks();
  camera.mockResolvedValue(photo);
  library.mockResolvedValue(photo);
  cameraPermission.mockResolvedValue({ granted: true } as ImagePicker.CameraPermissionResponse);
});

const base = `/v1/viajes/${TRIP_ID}`;
const READING = {
  amount: { amountMinor: 5600, currency: "JPY" },
  merchant: "Gion Tea House",
  date: "2030-10-14",
};

function serve(ticket: () => Response | Promise<Response>, trip = tripFixture()) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, trip),
    [`POST ${base}/tickets`]: ticket,
  });
}

async function takePhoto() {
  await fireEvent.press(await screen.findByRole("button", { name: "Hacer foto" }));
}

describe("ScanReceiptScreen", () => {
  it("sends the shrunk photo and shows the amount, the merchant and the date it read", async () => {
    const calls = serve(() => reply(200, READING));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await takePhoto();
    expect(await screen.findByText("Hemos leído el ticket")).toBeTruthy();
    expect(screen.getByText("5.600 ¥")).toBeTruthy();
    expect(screen.getByText("Gion Tea House")).toBeTruthy();
    expect(screen.getByText("14 oct 2030")).toBeTruthy();
    expect(calls.find((c) => c.key === `POST ${base}/tickets`)?.body).toEqual({
      imageBase64: "QUJD",
      mimeType: "image/jpeg",
    });
  });

  it("«Usar estos datos» goes back to «Añadir gasto» with the reading and saves nothing", async () => {
    const calls = serve(() => reply(200, READING));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await takePhoto();
    await fireEvent.press(await screen.findByRole("button", { name: "Usar estos datos" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({
      pathname: "/viajes/[tripId]/gasto/nuevo",
      params: {
        tripId: TRIP_ID,
        amountMinor: "5600",
        currency: "JPY",
        merchant: "Gion Tea House",
        date: "2030-10-14",
      },
    });
    expect(calls.filter((c) => !c.key.startsWith("GET ") && !c.key.endsWith("/tickets"))).toEqual(
      [],
    );
  });

  it("lets «Usar estos datos» through with a reading that found only the merchant", async () => {
    serve(() => reply(200, { amount: null, merchant: "Bar Pontocho", date: null }));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await takePhoto();
    expect(await screen.findAllByText("—")).toHaveLength(2);
    await fireEvent.press(screen.getByRole("button", { name: "Usar estos datos" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({
      pathname: "/viajes/[tripId]/gasto/nuevo",
      params: { tripId: TRIP_ID, merchant: "Bar Pontocho" },
    });
  });

  it("«Repetir» goes back to taking the photo", async () => {
    serve(() => reply(200, READING));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await takePhoto();
    await fireEvent.press(await screen.findByRole("button", { name: "Repetir" }));
    expect(await screen.findByRole("button", { name: "Hacer foto" })).toBeTruthy();
    expect(screen.queryByText("Hemos leído el ticket")).toBeNull();
  });

  it("reads a photo chosen from the gallery", async () => {
    const calls = serve(() => reply(200, READING));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Elegir una foto de la galería" }),
    );
    expect(await screen.findByText("Hemos leído el ticket")).toBeTruthy();
    expect(library).toHaveBeenCalledTimes(1);
    expect(camera).not.toHaveBeenCalled();
    expect(calls.some((c) => c.key === `POST ${base}/tickets`)).toBe(true);
  });

  it("shows the daily limit on a 429 RECEIPT_LIMIT and offers typing it by hand", async () => {
    serve(() => apiError(429, "RECEIPT_LIMIT"));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await takePhoto();
    expect(
      await screen.findByText("Has llegado al máximo de tickets de hoy. Puedes escribirlo a mano"),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Repetir" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Escribirlo a mano" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("says it could not read the ticket on a 422 RECEIPT_UNREADABLE, with «Repetir»", async () => {
    serve(() => apiError(422, "RECEIPT_UNREADABLE"));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await takePhoto();
    expect(await screen.findByText("No hemos podido leer el ticket")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Repetir" }));
    expect(await screen.findByRole("button", { name: "Hacer foto" })).toBeTruthy();
  });

  it("shows the generic error with «Repetir» and the hint to type it by hand on a 503", async () => {
    serve(() => apiError(503, "SERVICE_UNAVAILABLE"));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await takePhoto();
    expect(await screen.findByText("No hemos podido leer el ticket ahora")).toBeTruthy();
    expect(screen.getByText("Repítelo en un momento o escríbelo a mano.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Repetir" })).toBeTruthy();
  });

  it("does nothing when the camera is closed without a photo", async () => {
    const calls = serve(() => reply(200, READING));
    camera.mockResolvedValue({ canceled: true, assets: null });
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await takePhoto();
    expect(screen.getByRole("button", { name: "Hacer foto" })).toBeTruthy();
    expect(calls.some((c) => c.key === `POST ${base}/tickets`)).toBe(false);
  });

  it("explains it needs the camera when the permission is denied, and does not open it", async () => {
    serve(() => reply(200, READING));
    cameraPermission.mockResolvedValue({ granted: false } as ImagePicker.CameraPermissionResponse);
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await takePhoto();
    expect(await screen.findByText(/Necesitamos la cámara/)).toBeTruthy();
    expect(camera).not.toHaveBeenCalled();
  });

  it("closes with the cross, back to «Añadir gasto» as it was", async () => {
    serve(() => reply(200, READING));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Cerrar cámara" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("does not offer scanning to a viewer", async () => {
    serve(() => reply(200, READING), tripFixture({ myRole: "viewer" }));
    await renderApp(<ScanReceiptScreen tripId={TRIP_ID} />);
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Hacer foto" })).toBeNull();
    });
    expect(await screen.findByText(/No tienes permiso/)).toBeTruthy();
  });
});
