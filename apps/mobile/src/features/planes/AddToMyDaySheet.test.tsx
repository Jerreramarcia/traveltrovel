import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { AddToMyDaySheet } from "./AddToMyDaySheet";
import { planDetailFixture, planId, renderApp, stopId } from "./testing";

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
  canDismiss: () => true,
  dismissAll: jest.fn(),
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const TRIP = "b1000000-0000-4000-8000-00000000000a";
const path = `POST /v1/planes/${planId(1)}/paradas/${stopId(2)}/a-mi-dia`;

function serve(trips: object[], post: () => Response = () => reply(201)) {
  return installFakeApi({
    [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture()),
    [`GET /v1/planes/${planId(1)}/usar/opciones`]: () => reply(200, { trips }),
    "GET /v1/viajes": () =>
      reply(200, {
        trips: [
          {
            id: TRIP,
            name: "Lisboa",
            destination: {
              name: "Lisboa",
              address: null,
              lat: 38.7,
              lng: -9.1,
              source: "search",
              ref: null,
            },
            timeZone: "Europe/Lisbon",
            startDate: "2027-02-14",
            endDate: "2027-02-16",
            status: "upcoming",
            archived: false,
            dayCount: 3,
            stopCount: 0,
            myRole: "traveler",
            currency: "EUR",
          },
        ],
      }),
    [path]: post,
  });
}

const trip = {
  tripId: TRIP,
  name: "Lisboa",
  days: 3,
  startDays: [],
  destinationMismatch: false,
};

const show = async () => {
  await renderApp(<AddToMyDaySheet planId={planId(1)} stopId={stopId(2)} />, { signedIn: true });
  await screen.findByRole("header", { name: "Añadir a mi día" });
};

describe("AddToMyDaySheet", () => {
  it("asks trip and day (any day of the trip) and goes to the trip's plan", async () => {
    const calls = serve([trip]);
    await show();
    await screen.findByRole("radio", { name: /^Lisboa/ });
    await fireEvent.press(screen.getByRole("radio", { name: /^Día 3/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Añadir" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP}`);
    });
    expect(calls.find((c) => c.key === path)?.body).toEqual({ tripId: TRIP, dayNumber: 3 });
  });

  it("without trips it says so and leads to creating one", async () => {
    serve([]);
    await show();
    expect(await screen.findByText("Todavía no tienes un viaje donde añadirla.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Crear un viaje" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/viajes/nuevo");
  });

  it("shows a failure and stays", async () => {
    serve([trip], () => apiError(500, "INTERNAL_ERROR"));
    await show();
    await screen.findByRole("radio", { name: /^Lisboa/ });
    await fireEvent.press(screen.getByRole("button", { name: "Añadir" }));
    expect(await screen.findByText("No hemos podido añadirlo. Inténtalo de nuevo.")).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
