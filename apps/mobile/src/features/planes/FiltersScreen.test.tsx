import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { FiltersScreen } from "./FiltersScreen";
import { getSearch, resetSearch, setSearch } from "./searchFilters";
import { plansFixture, renderApp } from "./testing";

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
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  resetSearch();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

function serve() {
  return installFakeApi({
    "GET /v1/planes": () => reply(200, { plans: plansFixture(), nextCursor: null }),
  });
}

describe("FiltersScreen", () => {
  it("offers duration, style and trust (price and «Encaja con mis fechas» are other phases)", async () => {
    serve();
    await renderApp(<FiltersScreen />);
    for (const label of [
      "1 día",
      "2 días",
      "3 días",
      "4 o más",
      "Gastronomía",
      "Cultura",
      "Naturaleza",
      "Con niños",
      "A pie",
    ]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    expect(screen.getByText("Confianza")).toBeOnTheScreen();
    expect(screen.getByRole("checkbox", { name: "Solo Plan probado" })).toBeOnTheScreen();
    expect(screen.getByRole("checkbox", { name: "Valoración de 4,5 o más" })).toBeOnTheScreen();
    expect(screen.queryByText("Precio")).toBeNull();
    expect(screen.queryByText(/Encaja/)).toBeNull();
  });

  it("«Solo Plan probado» asks for verified=true and «Valoración de 4,5 o más» for minRating=4.5", async () => {
    const calls = serve();
    await renderApp(<FiltersScreen />);
    const verified = screen.getByRole("checkbox", { name: "Solo Plan probado" });
    expect(verified.props).toMatchObject({ accessibilityState: { checked: false } });
    await fireEvent.press(verified);
    await waitFor(() => {
      expect(calls.at(-1)?.search).toContain("verified=true");
    });
    expect(calls.at(-1)?.search).not.toContain("minRating");
    await fireEvent.press(screen.getByRole("checkbox", { name: "Valoración de 4,5 o más" }));
    await waitFor(() => {
      expect(calls.at(-1)?.search).toContain("minRating=4.5");
    });
    expect(calls.at(-1)?.search).toContain("verified=true");
    expect(getSearch()).toMatchObject({ verified: true, minRating: true });
    expect(screen.getByRole("checkbox", { name: "Solo Plan probado" }).props).toMatchObject({
      accessibilityState: { checked: true },
    });
    // Volver a tocarla la quita.
    await fireEvent.press(screen.getByRole("checkbox", { name: "Solo Plan probado" }));
    await waitFor(() => {
      expect(calls.at(-1)?.search).not.toContain("verified");
    });
  });

  it("choosing a duration and a style changes the search and the query", async () => {
    const calls = serve();
    await renderApp(<FiltersScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "3 días" }));
    await fireEvent.press(screen.getByRole("button", { name: "Gastronomía" }));
    expect(getSearch()).toMatchObject({ duracion: "3", categoria: "gastronomia" });
    await waitFor(() => {
      const last = calls.at(-1)?.search ?? "";
      expect(last).toContain("duracion=3");
      expect(last).toContain("categoria=gastronomia");
    });
    expect(screen.getByRole("button", { name: "3 días" }).props).toMatchObject({
      accessibilityState: { selected: true },
    });
    // Tocar la marcada la quita.
    await fireEvent.press(screen.getByRole("button", { name: "3 días" }));
    expect(getSearch().duracion).toBeNull();
  });

  it("«4 o más» is the 4+ duration", async () => {
    serve();
    await renderApp(<FiltersScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "4 o más" }));
    expect(getSearch().duracion).toBe("4+");
  });

  it("«Borrar todo» clears the filters and keeps the text", async () => {
    serve();
    setSearch({
      q: "lisboa",
      duracion: "2",
      categoria: "cultura",
      verified: true,
      minRating: true,
      order: "best_rated",
    });
    await renderApp(<FiltersScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Borrar todo" }));
    // El orden no es un filtro: se queda.
    expect(getSearch()).toEqual({
      q: "lisboa",
      duracion: null,
      categoria: null,
      verified: false,
      minRating: false,
      order: "best_rated",
    });
  });

  it("«Ver N planes» shows the count and goes back to the results", async () => {
    serve();
    await renderApp(<FiltersScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ver 3 planes" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("the close circle goes back", async () => {
    serve();
    await renderApp(<FiltersScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar filtros" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
