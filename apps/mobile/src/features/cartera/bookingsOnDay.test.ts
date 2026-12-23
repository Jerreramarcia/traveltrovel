import { bookingsOnDay } from "./bookingsOnDay";
import { bookingsFixture, HOTEL_ID } from "./testing";

describe("bookingsOnDay", () => {
  it("un alojamiento del 14 al 17 sale cada noche y no el día de salida", () => {
    const night = (date: string) =>
      bookingsOnDay(bookingsFixture(), date).find((entry) => entry.booking.id === HOTEL_ID);
    expect(night("2030-10-14")?.night).toEqual({ n: 1, of: 3 });
    expect(night("2030-10-15")?.night).toEqual({ n: 2, of: 3 });
    expect(night("2030-10-16")?.night).toEqual({ n: 3, of: 3 });
    expect(night("2030-10-17")).toBeUndefined();
    expect(night("2030-10-13")).toBeUndefined();
  });

  it("el resto de reservas sale solo en su startDate, sin noche", () => {
    const day14 = bookingsOnDay(bookingsFixture(), "2030-10-14");
    expect(day14.map((entry) => entry.booking.title)).toEqual([
      "Vuelo Madrid → Osaka",
      "Hotel Gion",
    ]);
    expect(day14[0]?.night).toBeUndefined();
    const day15 = bookingsOnDay(bookingsFixture(), "2030-10-15");
    expect(day15.map((entry) => entry.booking.title)).toEqual(["Hotel Gion", "Ceremonia del té"]);
    expect(bookingsOnDay(bookingsFixture(), "2030-10-17")).toEqual([]);
  });

  it("un alojamiento sin endDate sale solo el día de entrada", () => {
    const hotel = bookingsFixture().find((b) => b.id === HOTEL_ID);
    if (hotel === undefined) throw new Error("fixture");
    const open = { ...hotel, endDate: null };
    expect(bookingsOnDay([open], "2030-10-14")).toEqual([{ booking: open }]);
    expect(bookingsOnDay([open], "2030-10-15")).toEqual([]);
  });
});
