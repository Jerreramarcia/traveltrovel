import { render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { RatingSummary } from "./RatingSummary";

const histogram = (five: number, four: number, three = 0, two = 0, one = 0) => ({
  "1": one,
  "2": two,
  "3": three,
  "4": four,
  "5": five,
});

describe("RatingSummary", () => {
  it("sin reseñas no pinta nada", async () => {
    await render(
      <RatingSummary summary={{ average: null, count: 0, histogram: histogram(0, 0) }} />,
    );
    expect(screen.toJSON()).toBeNull();
  });

  it("pinta la media con un decimal, el número de reseñas y las barras de 5 a 1", async () => {
    await render(
      <RatingSummary summary={{ average: 4.86, count: 94, histogram: histogram(83, 8, 2, 1) }} />,
    );
    expect(screen.getByText("4,9")).toBeOnTheScreen();
    expect(screen.getByText("94 reseñas")).toBeOnTheScreen();
    const bars = screen.getAllByTestId(/^rating-bar-/).map((bar) => String(bar.props.testID));
    expect(bars).toEqual([
      "rating-bar-5",
      "rating-bar-4",
      "rating-bar-3",
      "rating-bar-2",
      "rating-bar-1",
    ]);
    expect(screen.getByLabelText("5 estrellas: 83 reseñas")).toBeOnTheScreen();
    expect(screen.getByTestId("rating-fill-5")).toHaveStyle({ width: "88%" });
    expect(screen.getByTestId("rating-fill-1")).toHaveStyle({ width: "0%" });
  });

  it("una sola reseña va en singular", async () => {
    await render(<RatingSummary summary={{ average: 5, count: 1, histogram: histogram(1, 0) }} />);
    expect(screen.getByText("5,0")).toBeOnTheScreen();
    expect(screen.getByText("1 reseña")).toBeOnTheScreen();
  });
});
