import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { scanFromURLAsync } from "expo-camera";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { BookingFormScreen } from "./BookingFormScreen";
import { bookingFixture, FLIGHT_ID, renderApp, TRIP_ID, tripFixture } from "./testing";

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

const scan = jest.mocked(scanFromURLAsync);
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const documents = jest.mocked(DocumentPicker.getDocumentAsync);

beforeEach(() => {
  jest.clearAllMocks();
});

const base = `/v1/viajes/${TRIP_ID}`;

function serve(trip = tripFixture()) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, trip),
    [`POST ${base}/reservas`]: () => reply(201, bookingFixture()),
    [`PUT ${base}/reservas/${FLIGHT_ID}`]: () => reply(200, bookingFixture()),
    [`GET ${base}/reservas/${FLIGHT_ID}`]: () => reply(200, bookingFixture()),
    [`POST ${base}/reservas/${FLIGHT_ID}/ficheros`]: () => reply(201, bookingFixture()),
  });
}

const created = (calls: ReturnType<typeof serve>) =>
  calls.find((call) => call.key === `POST ${base}/reservas`)?.body as Record<string, unknown>;

async function typeTitle(title: string) {
  await fireEvent.changeText(await screen.findByLabelText("Título"), title);
}

async function pickImage() {
  library.mockResolvedValueOnce({
    canceled: false,
    assets: [{ uri: "file:///billete.jpg", width: 1200, height: 1600, mimeType: "image/jpeg" }],
  });
  await fireEvent.press(screen.getByRole("button", { name: "Adjuntar foto" }));
}

describe("BookingFormScreen", () => {
  it("no deja guardar sin título", async () => {
    const calls = serve();
    await renderApp(<BookingFormScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Ponle un título a la reserva.")).toBeTruthy();
    expect(created(calls)).toBeUndefined();
  });

  it("guarda para todo el grupo por defecto y vuelve a la Cartera", async () => {
    const calls = serve();
    await renderApp(<BookingFormScreen tripId={TRIP_ID} />);
    await typeTitle("  Museo Manga  ");
    await fireEvent.press(screen.getByRole("radio", { name: "Actividad" }));
    await fireEvent.changeText(screen.getByLabelText("Hora"), "10:30");
    await fireEvent.changeText(screen.getByLabelText("Localizador"), "MM-77");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/cartera`);
    });
    expect(created(calls)).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
      kind: "activity",
      title: "Museo Manga",
      startDate: "2030-10-14",
      startTime: "10:30",
      endDate: null,
      endTime: null,
      locator: "MM-77",
      notes: null,
      price: null,
      code: null,
      visibility: "group",
    });
  });

  it("con «Solo para mí» manda visibility private", async () => {
    const calls = serve();
    await renderApp(<BookingFormScreen tripId={TRIP_ID} />);
    await typeTitle("Seguro de viaje");
    expect(screen.getByRole("radio", { name: "Para todo el grupo" })).toBeChecked();
    await fireEvent.press(screen.getByRole("radio", { name: "Solo para mí" }));
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(created(calls)).toBeDefined();
    });
    expect(created(calls)).toMatchObject({ visibility: "private" });
  });

  it("a quien solo ve el viaje solo le ofrece «Solo para mí»", async () => {
    const calls = serve(tripFixture({ myRole: "viewer" }));
    await renderApp(<BookingFormScreen tripId={TRIP_ID} />);
    await typeTitle("Mi tren");
    expect(screen.queryByRole("radio", { name: "Para todo el grupo" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Solo para mí" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(created(calls)).toMatchObject({ visibility: "private" });
    });
  });

  it("al adjuntar una imagen con un QR legible rellena el código y sube la imagen", async () => {
    scan.mockResolvedValueOnce([
      { type: "qr", data: "QR-123", cornerPoints: [], bounds: undefined },
    ] as never);
    const calls = serve();
    await renderApp(<BookingFormScreen tripId={TRIP_ID} />);
    await typeTitle("Ceremonia del té");
    await pickImage();
    expect(await screen.findByText("Código QR leído de la imagen")).toBeTruthy();
    expect(scan).toHaveBeenCalledWith("file:///billete.jpg", ["qr", "aztec", "pdf417"]);
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalled();
    });
    expect(created(calls)).toMatchObject({ code: { text: "QR-123", format: "qr" } });
    // La imagen sube a la reserva que devolvió la API.
    expect(calls.some((call) => call.key === `POST ${base}/reservas/${FLIGHT_ID}/ficheros`)).toBe(
      true,
    );
  });

  it("si la imagen no tiene un código legible, se guarda sin código", async () => {
    scan.mockResolvedValueOnce([]);
    const calls = serve();
    await renderApp(<BookingFormScreen tripId={TRIP_ID} />);
    await typeTitle("Entrada al museo");
    await pickImage();
    expect(await screen.findByText("No encontramos ningún código en la imagen.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalled();
    });
    expect(created(calls)).toMatchObject({ code: null });
    expect(calls.some((call) => call.key === `POST ${base}/reservas/${FLIGHT_ID}/ficheros`)).toBe(
      true,
    );
  });

  it("adjunta un PDF sin intentar leer un código", async () => {
    documents.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: "file:///reserva.pdf",
          name: "reserva.pdf",
          size: 2048,
          mimeType: "application/pdf",
          lastModified: 0,
        },
      ],
    });
    serve();
    await renderApp(<BookingFormScreen tripId={TRIP_ID} />);
    await typeTitle("Hotel");
    await fireEvent.press(screen.getByRole("button", { name: "Adjuntar PDF" }));
    expect(await screen.findByText("reserva.pdf")).toBeTruthy();
    expect(scan).not.toHaveBeenCalled();
  });

  it("rechaza un fichero de más de 10 MB", async () => {
    documents.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: "file:///grande.pdf",
          name: "grande.pdf",
          size: 10_485_761,
          mimeType: "application/pdf",
          lastModified: 0,
        },
      ],
    });
    serve();
    await renderApp(<BookingFormScreen tripId={TRIP_ID} />);
    await typeTitle("Hotel");
    await fireEvent.press(screen.getByRole("button", { name: "Adjuntar PDF" }));
    expect(await screen.findByText("Ese fichero pasa de 10 MB.")).toBeTruthy();
    expect(screen.queryByText("grande.pdf")).toBeNull();
  });

  it("al editar carga la reserva y manda los cambios con PUT", async () => {
    const calls = serve();
    await renderApp(<BookingFormScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    const title = await screen.findByLabelText("Título");
    expect(title.props.value).toBe("Vuelo Madrid → Osaka");
    await fireEvent.changeText(title, "Vuelo Madrid → Kioto");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/reserva/${FLIGHT_ID}`);
    });
    const put = calls.find((call) => call.key === `PUT ${base}/reservas/${FLIGHT_ID}`);
    expect(put?.body).toMatchObject({
      title: "Vuelo Madrid → Kioto",
      startDate: "2030-10-14",
      startTime: "07:40",
      locator: "X9K2LM",
      price: { amountMinor: 61200, currency: "EUR" },
      visibility: "group",
    });
    expect(put?.body).not.toHaveProperty("id");
  });

  it("al editar la reserva de otra persona no ofrece «Solo para mí» (el servidor no lo deja)", async () => {
    const theirs = bookingFixture({ createdBy: { name: "Ana" }, mine: false });
    const calls = installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/reservas/${FLIGHT_ID}`]: () => reply(200, theirs),
      [`PUT ${base}/reservas/${FLIGHT_ID}`]: () => reply(200, theirs),
    });
    await renderApp(<BookingFormScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
    expect(await screen.findByRole("radio", { name: "Para todo el grupo" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "Solo para mí" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalled();
    });
    const put = calls.find((call) => call.key === `PUT ${base}/reservas/${FLIGHT_ID}`);
    expect(put?.body).toMatchObject({ visibility: "group" });
  });

  describe("eliminar en dos pasos", () => {
    const serveEditing = () =>
      installFakeApi({
        [`GET ${base}`]: () => reply(200, tripFixture()),
        [`GET ${base}/reservas/${FLIGHT_ID}`]: () => reply(200, bookingFixture()),
        [`DELETE ${base}/reservas/${FLIGHT_ID}`]: () => reply(204),
      });
    const deletes = (calls: ReturnType<typeof serveEditing>) =>
      calls.filter((call) => call.key === `DELETE ${base}/reservas/${FLIGHT_ID}`);

    it("el primer toque solo avisa de que no se puede deshacer: no borra nada", async () => {
      const calls = serveEditing();
      await renderApp(<BookingFormScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Eliminar reserva" }));
      expect(
        screen.getByText("No se puede deshacer: se borran también sus ficheros."),
      ).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Eliminar reserva" })).toBeNull();
      expect(deletes(calls)).toHaveLength(0);
      expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    });

    it("el segundo toque borra y vuelve a la Cartera", async () => {
      const calls = serveEditing();
      await renderApp(<BookingFormScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Eliminar reserva" }));
      await fireEvent.press(screen.getByRole("button", { name: "Sí, eliminar la reserva" }));
      await waitFor(() => {
        expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/cartera`);
      });
      expect(deletes(calls)).toHaveLength(1);
    });

    it("si el servidor falla, se queda en la pantalla con el error", async () => {
      installFakeApi({
        [`GET ${base}`]: () => reply(200, tripFixture()),
        [`GET ${base}/reservas/${FLIGHT_ID}`]: () => reply(200, bookingFixture()),
        [`DELETE ${base}/reservas/${FLIGHT_ID}`]: () =>
          reply(500, { error: { code: "INTERNAL", message: "" } }),
      });
      await renderApp(<BookingFormScreen tripId={TRIP_ID} bookingId={FLIGHT_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Eliminar reserva" }));
      await fireEvent.press(screen.getByRole("button", { name: "Sí, eliminar la reserva" }));
      expect(await screen.findByText("No pudimos eliminar la reserva.")).toBeTruthy();
      expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    });

    it("una reserva nueva no ofrece eliminar", async () => {
      serve();
      await renderApp(<BookingFormScreen tripId={TRIP_ID} />);
      await screen.findByLabelText("Título");
      expect(screen.queryByRole("button", { name: "Eliminar reserva" })).toBeNull();
    });
  });
});
