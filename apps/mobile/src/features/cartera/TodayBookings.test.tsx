import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { bookingsOnDay } from "./bookingsOnDay";
import { bookingsFixture, HOTEL_ID, renderApp, TRIP_ID, tripFixture } from "./testing";
import { TodayBookings, TodayBookingsOfTrip } from "./TodayBookings";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

describe("TodayBookings", () => {
  it("lista las reservas que recibe, con «Noche n de N», y abre cada una", async () => {
    await renderApp(
      <TodayBookings tripId={TRIP_ID} entries={bookingsOnDay(bookingsFixture(), "2030-10-15")} />,
    );
    expect(screen.getByText("Reservas")).toBeTruthy();
    expect(screen.getByText("Ceremonia del té")).toBeTruthy();
    expect(screen.getByText("Noche 2 de 3 · Localizador HK4F2Q")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /Hotel Gion/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/reserva/${HOTEL_ID}`);
  });

  it("sin reservas no pinta nada", async () => {
    await renderApp(<TodayBookings tripId={TRIP_ID} entries={[]} />);
    expect(screen.queryByText("Reservas")).toBeNull();
  });
});

describe("TodayBookingsOfTrip", () => {
  const base = `/v1/viajes/${TRIP_ID}`;
  const serve = () =>
    installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture({ timeZone: "Asia/Tokyo" })),
      [`GET ${base}/reservas`]: () => reply(200, { bookings: bookingsFixture() }),
    });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("usa el día del destino, no el del teléfono", async () => {
    // 2030-10-15 00:30 en Tokio es 14 oct 15:30Z: en el teléfono (UTC) aún es el 14.
    jest.useFakeTimers({ now: new Date("2030-10-14T15:30:00Z"), advanceTimers: true });
    serve();
    await renderApp(<TodayBookingsOfTrip tripId={TRIP_ID} />);
    expect(await screen.findByText("Ceremonia del té")).toBeTruthy();
    expect(screen.getByText(/Noche 2 de 3/)).toBeTruthy();
    expect(screen.queryByText("Vuelo Madrid → Osaka")).toBeNull();
  });
});
