import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { ItineraryScreen } from "./ItineraryScreen";
import { renderApp, stopFixture, TRIP_ID, tripWithStops } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: () => undefined,
}));

const A = "0190a000-0000-7000-8000-0000000000a1";
const B = "0190a000-0000-7000-8000-0000000000a2";
const nishiki = stopFixture({
  id: A,
  startTime: "08:30",
  durationMinutes: 60,
  estimatedCost: { amountMinor: 1100, currency: "EUR" },
  notes: "Llega antes de las 9.",
  place: { ...stopFixture().place, name: "Desayuno en Nishiki" },
});
const gion = stopFixture({
  id: B,
  startTime: "10:30",
  durationMinutes: 120,
  estimatedCost: { amountMinor: 0, currency: "EUR" },
  place: { ...stopFixture().place, name: "Santuario Yasaka y Gion" },
  travelFromPrevious: {
    distanceMeters: 1100,
    minutes: 14,
    mode: "walk",
    estimator: "straight-line",
  },
});

const slot = (photos: number, videos: number, name: string, tip: string | null = null) => ({
  photos,
  videos,
  tip,
  render: (badge: React.ReactNode) => (
    <>
      {badge}
      <Text>{name}</Text>
    </>
  ),
});

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  installFakeApi({
    [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripWithStops([nishiki, gion])),
  });
});

const media = { [A]: slot(2, 1, "carrusel Nishiki"), [B]: slot(3, 0, "carrusel Gion") };

describe("Plan del viaje «Con fotos»", () => {
  it("switches from Compacto to Con fotos and paints each stop with its carousel and details", async () => {
    await renderApp(<ItineraryScreen tripId={TRIP_ID} mediaByStop={media} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Con fotos" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Día 1" }));

    expect(screen.getByText("2 paradas · 5 fotos y 1 vídeo")).toBeTruthy();
    expect(screen.getByText("carrusel Nishiki")).toBeTruthy();
    expect(screen.getByText("carrusel Gion")).toBeTruthy();
    expect(screen.getByText("08:30")).toBeTruthy();
    expect(screen.getByText("1 h · ≈ 11,00 €")).toBeTruthy();
    expect(screen.getByText("Llega antes de las 9.")).toBeTruthy();
    expect(screen.getByText("2 h · gratis")).toBeTruthy();
    expect(screen.getByText("≈ 1,1 km · 14 min a pie")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Abrir Santuario Yasaka y Gion" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/parada/${B}`);

    await fireEvent.press(screen.getByRole("button", { name: "Compacto" }));
    expect(screen.queryByText("carrusel Gion")).toBeNull();
  });

  it("prefers the tip of the plan the stop was copied from over the notes", async () => {
    await renderApp(
      <ItineraryScreen
        tripId={TRIP_ID}
        initialView="photos"
        mediaByStop={{ [A]: slot(0, 0, "nada", "Ve temprano.") }}
      />,
    );
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 1" }));
    expect(screen.getByText("Ve temprano.")).toBeTruthy();
    expect(screen.queryByText("Llega antes de las 9.")).toBeNull();
    expect(screen.getByText("2 paradas")).toBeTruthy();
  });

  it("has no switch without photos to show", async () => {
    await renderApp(<ItineraryScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 1" }));
    expect(screen.getByText("Desayuno en Nishiki")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Con fotos" })).toBeNull();
  });
});
