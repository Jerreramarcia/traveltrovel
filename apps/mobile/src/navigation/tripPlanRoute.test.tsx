import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import Route from "../../app/viajes/[tripId]/(pestanas)/index";
import { enqueuePhotos } from "../features/medios/queue/testing";
import { apiBaseUrl } from "../lib/api";
import "../lib/i18n";
import { refocus } from "../lib/focusEffectMock";
import { setNetwork } from "../lib/offlineTesting";
import { installFakeApi, reply } from "../lib/testing";
import {
  pullToRefresh,
  renderApp,
  stopFixture,
  TRIP_ID,
  tripWithStops,
} from "../features/viajes/testing";

jest.mock("../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../lib/secureStoreMock")>("../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../lib/focusEffectMock")>("../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
  useLocalSearchParams: () => ({ vista: "fotos" }),
  useSegments: () => [],
}));
jest.mock("./tripTabId", () => ({
  useTripTabId: () => "0190a000-0000-7000-8000-000000000001",
}));
jest.mock("../features/perfil", () => ({
  PrivateScreen: ({ children }: { children: React.ReactNode }) => children,
}));

const PLAN = "0190a000-0000-7000-8000-0000000000e1";
const PLAN_STOP = "0190a000-0000-7000-8000-0000000000e2";
const A = "0190a000-0000-7000-8000-0000000000a1";

const media = (id: string, kind: "photo" | "video") => ({
  id,
  stopId: PLAN_STOP,
  kind,
  position: 0,
  width: 100,
  height: 100,
  durationSeconds: kind === "video" ? 10 : null,
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  await setNetwork({ online: true });
});

it("a stop copied from a plan also shows the plan photos, next to the trip ones", async () => {
  const stop = stopFixture({
    id: A,
    sourcePlan: { planId: PLAN, version: 1, stopId: PLAN_STOP },
  });
  installFakeApi({
    [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripWithStops([stop])),
    [`GET /v1/viajes/${TRIP_ID}/medios-por-parada`]: () =>
      reply(200, {
        stops: [
          {
            stopId: A,
            photos: [
              {
                id: "0190a000-0000-7000-8000-0000000000f1",
                tripId: TRIP_ID,
                dayNumber: 1,
                stopId: A,
                takenAt: null,
                width: 10,
                height: 10,
                uploadedBy: { name: "Ana" },
                mine: false,
                createdAt: "2030-10-20T10:00:00.000Z",
              },
            ],
            videos: [],
          },
        ],
      }),
    [`GET /v1/planes/${PLAN}`]: () =>
      reply(200, {
        id: PLAN,
        title: "Kioto en 3 días",
        author: { name: "Marta R." },
        checkedOn: null,
        saved: false,
        itinerary: [
          {
            day: 1,
            title: "Higashiyama",
            stops: [{ id: PLAN_STOP, name: "Nishiki", tip: "Llega pronto." }],
          },
        ],
        media: [
          media("0190a000-0000-7000-8000-0000000000b1", "photo"),
          media("0190a000-0000-7000-8000-0000000000b2", "video"),
        ],
      }),
  });
  await renderApp(<Route />);
  await fireEvent.press(await screen.findByRole("tab", { name: /^Día 1, / }));
  expect(await screen.findByText("1 parada")).toBeTruthy();
  expect(screen.getByText("Llega pronto.")).toBeTruthy();
  expect(screen.getByText("1 / 3")).toBeTruthy();
});

it("asks for the photos again on focus and on pull to refresh", async () => {
  const calls = installFakeApi({
    [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripWithStops([stopFixture({ id: A })])),
    [`GET /v1/viajes/${TRIP_ID}/medios-por-parada`]: () => reply(200, { stops: [] }),
  });
  const asked = () => calls.filter((call) => call.key.endsWith("/medios-por-parada")).length;
  await renderApp(<Route />);
  await screen.findByRole("tab", { name: /^Día 1, / });
  await waitFor(() => {
    expect(asked()).toBe(1);
  });
  await act(() => {
    refocus();
  });
  await waitFor(() => {
    expect(asked()).toBe(2);
  });
  await pullToRefresh();
  await waitFor(() => {
    expect(asked()).toBe(3);
  });
});

it("the trip tabs keep the upload queue banner", async () => {
  await enqueuePhotos(1);
  installFakeApi({
    [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripWithStops([stopFixture({ id: A })])),
  });
  await renderApp(<Route />);
  expect(await screen.findByRole("button", { name: "Subiendo 0 de 1. Ver" })).toBeTruthy();
});

it("the header counts the trip's photos, takes its cover from them and offers «Añadir»", async () => {
  const photo = {
    id: "0190a000-0000-7000-8000-0000000000f1",
    tripId: TRIP_ID,
    dayNumber: 1,
    stopId: A,
    takenAt: null,
    width: 10,
    height: 10,
    uploadedBy: { name: "Ana" },
    mine: false,
    private: false,
    createdAt: "2030-10-20T10:00:00.000Z",
  };
  installFakeApi({
    [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripWithStops([stopFixture({ id: A })])),
    [`GET /v1/viajes/${TRIP_ID}/fotos`]: () => reply(200, { photos: [photo], nextCursor: null }),
    [`GET /v1/viajes/${TRIP_ID}/videos`]: () => reply(200, { videos: [], nextCursor: null }),
  });
  await renderApp(<Route />);
  expect(await screen.findByRole("link", { name: "1 foto" })).toBeTruthy();
  // El viaje va por el día 2: la parada con la foto es del día 1.
  await fireEvent.press(screen.getByRole("tab", { name: /^Día 1, / }));
  expect(screen.getByTestId("timeline-cover").props.source).toMatchObject({
    uri: `http://api.test/v1/viajes/${TRIP_ID}/fotos/${photo.id}/imagen`,
  });
  expect(screen.getByRole("button", { name: "Añadir fotos o un recuerdo" })).toBeTruthy();
});
