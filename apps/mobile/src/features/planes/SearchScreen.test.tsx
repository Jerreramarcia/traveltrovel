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
  it("lists the plans with their count and the two orders, with no price pieces", async () => {
    serve();
    await renderApp(<SearchScreen />);
    expect(await screen.findByText("3 planes")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Lisboa en 3 días, 3 días/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Recomendados", checked: true })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Mejor valorados", checked: false })).toBeTruthy();
    expect(screen.queryByText(/€/)).toBeNull();
    expect(screen.queryByText(/Encaja/)).toBeNull();
  });

  it("«Mejor valorados» asks for order=best_rated and «Recomendados» goes back", async () => {
    const calls = serve();
    await renderApp(<SearchScreen />);
    await screen.findByText("3 planes");
    expect(calls.at(-1)?.search).not.toContain("order");
    await fireEvent.press(screen.getByRole("radio", { name: "Mejor valorados" }));
    await waitFor(() => {
      expect(calls.at(-1)?.search).toContain("order=best_rated");
    });
    expect(screen.getByRole("radio", { name: "Mejor valorados" }).props).toMatchObject({
      accessibilityState: { checked: true },
    });
    await fireEvent.press(screen.getByRole("radio", { name: "Recomendados" }));
    await waitFor(() => {
      expect(calls.at(-1)?.search).not.toContain("order");
    });
  });

  it("the trust filters are chips that remove themselves", async () => {
    const calls = serve();
    setSearch({ verified: true, minRating: true });
    await renderApp(<SearchScreen />);
    await waitFor(() => {
      expect(calls.at(-1)?.search).toContain("verified=true");
    });
    expect(calls.at(-1)?.search).toContain("minRating=4.5");
    await fireEvent.press(await screen.findByRole("button", { name: "Plan probado" }));
    await waitFor(() => {
      expect(calls.at(-1)?.search).not.toContain("verified");
    });
    await fireEvent.press(screen.getByRole("button", { name: "Valoración de 4,5 o más" }));
    await waitFor(() => {
      expect(calls.at(-1)?.search).not.toContain("minRating");
    });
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

describe("SearchScreen typing and paging", () => {
  it("keeps the same input mounted while the search changes, and delays the request", async () => {
    const calls = installFakeApi({
      "GET /v1/planes": () => {
        const q = new URLSearchParams(calls.at(-1)?.search).get("q");
        return reply(200, { plans: q === "zz" ? [] : plansFixture(), nextCursor: null });
      },
    });
    await renderApp(<SearchScreen />);
    await screen.findByText("3 planes");
    const before = screen.getByLabelText("Buscar destino");
    await fireEvent.changeText(before, "lis");
    // Aún no se ha pedido nada con el texto.
    expect(calls.some((call) => call.search.includes("q=lis"))).toBe(false);
    await waitFor(() => {
      expect(calls.some((call) => call.search.includes("q=lis"))).toBe(true);
    });
    expect(screen.getByLabelText("Buscar destino")).toBe(before);
    // Con resultados -> sin resultados -> con resultados: el campo sigue siendo el mismo.
    await fireEvent.changeText(before, "zz");
    expect(await screen.findByText("No hay planes para «zz»")).toBeTruthy();
    expect(screen.getByLabelText("Buscar destino")).toBe(before);
    await fireEvent.changeText(before, "lisboa");
    expect(await screen.findByText("3 planes")).toBeTruthy();
    expect(screen.getByLabelText("Buscar destino")).toBe(before);
  });

  it("asks for the next page when the list is scrolled to the end and appends it", async () => {
    const [one, two, three] = plansFixture();
    const calls = installFakeApi({
      "GET /v1/planes": () => {
        const cursor = new URLSearchParams(calls.at(-1)?.search).get("cursor");
        return cursor === null
          ? reply(200, { plans: [one, two], nextCursor: "c2" })
          : reply(200, { plans: [three], nextCursor: null });
      },
    });
    await renderApp(<SearchScreen />);
    await screen.findByText("2 planes");
    await fireEvent.scroll(screen.getByTestId("search-scroll"), {
      nativeEvent: {
        contentOffset: { y: 500 },
        contentSize: { height: 800 },
        layoutMeasurement: { height: 400 },
      },
    });
    expect(await screen.findByText("3 planes")).toBeTruthy();
    expect(calls.some((call) => call.search.includes("cursor=c2"))).toBe(true);
    expect(screen.getByRole("button", { name: "Marrakech en 3 días, 3 días" })).toBeTruthy();
  });
});
