import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { pullToRefresh, renderApp, stopFixture, TRIP_ID, tripWithStops } from "./testing";
import { TimelineScreen } from "./TimelineScreen";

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

const named = (id: string, name: string) => ({
  id: `0190a000-0000-7000-8000-0000000000${id}`,
  place: { ...stopFixture().place, name },
});
const desayuno = stopFixture({
  ...named("b1", "Desayuno en Nishiki"),
  startTime: "08:30",
  durationMinutes: 60,
  estimatedCost: { amountMinor: 1100, currency: "EUR" },
});
const te = stopFixture({
  ...named("b2", "Ceremonia del té"),
  startTime: "15:30",
  estimatedCost: { amountMinor: 3500, currency: "EUR" },
  travelFromPrevious: {
    distanceMeters: 1200,
    minutes: 15,
    mode: "walk",
    estimator: "straight-line",
  },
});
const entrada = stopFixture({
  ...named("b3", "Entrada al templo"),
  startTime: "17:00",
  estimatedCost: { amountMinor: 3000, currency: "JPY" },
  travelFromPrevious: {
    distanceMeters: 5400,
    minutes: 70,
    mode: "walk",
    estimator: "straight-line",
  },
});
const dayTwo = stopFixture({ ...named("b4", "Fushimi Inari"), dayNumber: 2 });
const route = `GET /v1/viajes/${TRIP_ID}`;
const trip = () => tripWithStops([desayuno, te, entrada, dayTwo], { dayCount: 3 });

describe("TimelineScreen", () => {
  it("shows the stops of the day with the travel between them", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<TimelineScreen tripId={TRIP_ID} dayNumber={1} />);
    expect(await screen.findByText("Desayuno en Nishiki")).toBeTruthy();
    expect(screen.getByText("≈ 1,2 km · 15 min a pie")).toBeTruthy();
    // Por encima de 3 km solo la distancia.
    expect(screen.getByText("≈ 5,4 km")).toBeTruthy();
    expect(screen.queryByText("Fushimi Inari")).toBeNull();
  });

  it("has exactly one header: the trip name", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<TimelineScreen tripId={TRIP_ID} dayNumber={1} />);
    await screen.findByText("Desayuno en Nishiki");
    expect(screen.getAllByRole("header")).toHaveLength(1);
  });

  it("adds the day's approximate cost per currency", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<TimelineScreen tripId={TRIP_ID} dayNumber={1} />);
    expect(await screen.findByText("Presupuesto del día")).toBeTruthy();
    expect(screen.getByText("≈ 46,00 € + ≈ 3.000 ¥")).toBeTruthy();
  });

  it("hides the budget when no stop has a cost", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<TimelineScreen tripId={TRIP_ID} dayNumber={2} />);
    expect(await screen.findByText("Fushimi Inari")).toBeTruthy();
    expect(screen.queryByText("Presupuesto del día")).toBeNull();
  });

  it("changes day by going to the day's route and opens a stop card", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<TimelineScreen tripId={TRIP_ID} dayNumber={1} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 2" }));
    expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/dia/2`);
    await fireEvent.press(screen.getByRole("button", { name: /Ceremonia del té/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/parada/${te.id}`);
  });

  it("says an empty day has no stops", async () => {
    installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<TimelineScreen tripId={TRIP_ID} dayNumber={3} />);
    expect(await screen.findByText("Este día aún no tiene paradas.")).toBeTruthy();
  });
});

describe("TimelineScreen · deslizar para recargar", () => {
  it("pulling down requests the trip again", async () => {
    const calls = installFakeApi({ [route]: () => reply(200, trip()) });
    await renderApp(<TimelineScreen tripId={TRIP_ID} dayNumber={1} />);
    await screen.findByText("Desayuno en Nishiki");
    const before = calls.filter((c) => c.key === route).length;
    await pullToRefresh();
    await waitFor(() => {
      expect(calls.filter((c) => c.key === route)).toHaveLength(before + 1);
    });
  });
});

describe("TimelineScreen · rol «Solo ver»", () => {
  it("a viewer sees the day without add, edit, move or delete actions", async () => {
    installFakeApi({
      [route]: () =>
        reply(
          200,
          tripWithStops([desayuno, te, entrada, dayTwo], { dayCount: 3, myRole: "viewer" }),
        ),
    });
    await renderApp(<TimelineScreen tripId={TRIP_ID} dayNumber={1} />);
    expect(await screen.findByText("Desayuno en Nishiki")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Editar|Añadir|Mover|Eliminar/ })).toBeNull();
  });
});
