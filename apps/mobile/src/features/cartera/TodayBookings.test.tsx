import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { bookingsFixture, HOTEL_ID, TRIP_ID } from "./testing";
import { TodayBookings } from "./TodayBookings";

const mockRouter = { push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

describe("TodayBookings", () => {
  it("lista las reservas que recibe y abre cada una", async () => {
    await render(<TodayBookings tripId={TRIP_ID} bookings={bookingsFixture()} />);
    expect(screen.getByText("Reservas")).toBeTruthy();
    expect(screen.getByText("Vuelo Madrid → Osaka")).toBeTruthy();
    expect(screen.getByText("Ceremonia del té")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /Hotel Gion/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/reserva/${HOTEL_ID}`);
  });

  it("sin reservas no pinta nada", async () => {
    await render(<TodayBookings tripId={TRIP_ID} bookings={[]} />);
    expect(screen.toJSON()).toBeNull();
  });
});
