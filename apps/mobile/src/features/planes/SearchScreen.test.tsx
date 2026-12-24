import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { planId, plansFixture, renderApp } from "./testing";
import { SearchScreen } from "./SearchScreen";
import { clearFilters, resetSearch, setSearch } from "./searchFilters";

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
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  resetSearch();
  clearFilters();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

function serve(plans = plansFixture()) {
  return installFakeApi({
    "GET /v1/planes": () => reply(200, { plans, nextCursor: null }),
  });
}

describe("SearchScreen", () => {
  it("lists the plans with their count, with no price or review pieces", async () => {
    serve();
    await renderApp(<SearchScreen />);
    expect(await screen.findByText("3 planes")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lisboa en 3 días, 3 días" })).toBeTruthy();
    expect(screen.queryByText("Mejor valorados")).toBeNull();
    expect(screen.queryByText(/€/)).toBeNull();
  });

  it("typing searches by text (without waiting for a second request per key)", async () => {
    const calls = serve();
    await renderApp(<SearchScreen />);
    await fireEvent.changeText(screen.getByLabelText("Buscar destino"), "lisboa");
    await waitFor(() => {
      expect(calls.some((call) => call.search.includes("q=lisboa"))).toBe(true);
    });
  });

  it("a card opens its plan", async () => {
    serve();
    await renderApp(<SearchScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Kioto en 4 días, 4 días" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(2)}`);
  });

  it("«Filtros» opens the filters, and the active ones are chips that remove themselves", async () => {
    const calls = serve();
    setSearch({ duracion: "3", categoria: "gastronomia" });
    await renderApp(<SearchScreen />);
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.search.includes("duracion=3") && call.search.includes("categoria=gastronomia"),
        ),
      ).toBe(true);
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Filtros" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/filtros");
    await fireEvent.press(screen.getByRole("button", { name: "3 días" }));
    await waitFor(() => {
      expect(calls.at(-1)?.search).not.toContain("duracion");
    });
    expect(screen.queryByRole("button", { name: "3 días" })).toBeNull();
  });

  it("with no results shows «Sin resultados» and «Quitar filtros» searches again without them", async () => {
    const calls = installFakeApi({
      "GET /v1/planes": () => reply(200, { plans: [], nextCursor: null }),
    });
    setSearch({ q: "Lisbon3", duracion: "3" });
    await renderApp(<SearchScreen />);
    expect(await screen.findByText("No hay planes para «Lisbon3»")).toBeTruthy();
    expect(
      screen.getByText(
        "Prueba con otro destino o quita algún filtro. También puedes crear tu propio itinerario.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("¿Sin conexión en el viaje?", { exact: false })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Quitar filtros" }));
    await waitFor(() => {
      const last = calls.at(-1)?.search ?? "";
      expect(last).toContain("q=Lisbon3");
      expect(last).not.toContain("duracion");
    });
  });

  it("«Crear mi propio itinerario» goes to create a trip", async () => {
    installFakeApi({ "GET /v1/planes": () => reply(200, { plans: [], nextCursor: null }) });
    setSearch({ q: "nada" });
    await renderApp(<SearchScreen />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Crear mi propio itinerario" }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith("/viajes/nuevo");
  });

  it("without a connection it says it needs one", async () => {
    await setNetwork({ online: false });
    onlineManager.setOnline(false);
    serve();
    await renderApp(<SearchScreen />);
    expect(await screen.findByText("Buscar necesita conexión")).toBeTruthy();
  });
});
