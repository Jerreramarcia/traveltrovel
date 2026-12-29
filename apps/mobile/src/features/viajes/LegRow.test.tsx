import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { LegRow } from "./LegRow";
import { openDirections } from "./openInMaps";
import { placeFixture } from "./testing";

jest.mock("./openInMaps", () => ({
  openDirections: jest.fn(() => Promise.resolve()),
  openInMaps: jest.fn(() => Promise.resolve()),
}));

const fushimi = placeFixture({ name: "Fushimi Inari-taisha", lat: 34.9671, lng: 135.7727 });
const kinkakuji = placeFixture({ name: "Kinkaku-ji", lat: 35.0394, lng: 135.7292 });
const walk = (distanceMeters: number, minutes: number) => ({
  distanceMeters,
  minutes,
  mode: "walk" as const,
  estimator: "straight-line",
});

type Node = { type: string; children: (Node | string)[] | null } | Node[] | null;

/** Lo que dice cada texto pintado, en orden (un texto vacío sale como ""). */
function texts(node: Node | string): string[] {
  if (node === null || typeof node === "string") return [];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (node.type === "Text")
    return [(node.children ?? []).filter((c) => typeof c === "string").join("")];
  return (node.children ?? []).flatMap(texts);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("LegRow", () => {
  it("says the distance and the minutes on foot up to 3 km", async () => {
    await render(
      <LegRow travel={walk(2700, 34)} travelNote={null} from={fushimi} to={kinkakuji} />,
    );
    expect(screen.getByText("≈ 2,7 km · 34 min a pie")).toBeTruthy();
  });

  it("says only the distance above 3 km", async () => {
    await render(
      <LegRow travel={walk(6300, 80)} travelNote={null} from={fushimi} to={kinkakuji} />,
    );
    expect(screen.getByText("≈ 6,3 km")).toBeTruthy();
    expect(screen.queryByText(/min a pie/)).toBeNull();
  });

  it("paints the author's note on its own line above the distance", async () => {
    await render(
      <LegRow
        travel={walk(6300, 80)}
        travelNote="JR Nara desde la estación de Kioto · 150 ¥"
        from={fushimi}
        to={kinkakuji}
      />,
    );
    expect(screen.getByText("JR Nara desde la estación de Kioto · 150 ¥")).toBeTruthy();
    expect(screen.getByText("≈ 6,3 km")).toBeTruthy();
  });

  it("«Cómo ir» opens the transit route from this stop to the next", async () => {
    await render(
      <LegRow travel={walk(2700, 34)} travelNote={null} from={fushimi} to={kinkakuji} />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Cómo ir a Kinkaku-ji" }));
    expect(openDirections).toHaveBeenCalledWith(
      { lat: 34.9671, lng: 135.7727 },
      { lat: 35.0394, lng: 135.7292 },
      "transit",
    );
  });

  it("without a computed travel still offers «Cómo ir»", async () => {
    await render(<LegRow travel={null} travelNote={null} from={fushimi} to={kinkakuji} />);
    expect(screen.getByRole("button", { name: "Cómo ir a Kinkaku-ji" })).toBeTruthy();
    expect(screen.queryByText(/≈/)).toBeNull();
  });

  it("without a note (a stop saved on the phone before 6c has none) paints no empty line", async () => {
    await render(
      <LegRow travel={walk(2700, 34)} travelNote={undefined} from={fushimi} to={kinkakuji} />,
    );
    // Solo el traslado y «Cómo ir».
    expect(texts(screen.toJSON())).toEqual(["≈ 2,7 km · 34 min a pie", "Cómo ir"]);
  });
});
