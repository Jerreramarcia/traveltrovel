import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { DiscoverScreen } from "./DiscoverScreen";
import { planId, plansFixture, renderApp } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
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
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

function serve() {
  const all = plansFixture();
  return installFakeApi({
    "GET /v1/planes": () => reply(200, { plans: all, nextCursor: null }),
  });
}

describe("DiscoverScreen", () => {
  it("shows the featured plans and a row per category, with no prices or other-phase pieces", async () => {
    const calls = serve();
    await renderApp(<DiscoverScreen header={null} />);
    expect(await screen.findByText("Planes destacados")).toBeTruthy();
    // El destacado y la ficha de su fila llevan el mismo título.
    expect(
      screen.getAllByRole("button", { name: /^Lisboa en 3 días,/ }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Escapadas de fin de semana")).toBeTruthy();
    // Una fila por categoría con planes (y la ficha de categoría del mismo nombre).
    expect(screen.getAllByText("Gastronomía").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Marta R. · 126 viajeros").length).toBeGreaterThan(0);
    expect(calls.some((call) => call.search.includes("destacados=true"))).toBe(true);
    expect(screen.queryByText(/€/)).toBeNull();
    expect(screen.queryByText(/Planifica/)).toBeNull();
    // El orden de siempre, con «Mejor valorados» al lado.
    expect(screen.getByRole("radio", { name: "Recomendados", checked: true })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Mejor valorados", checked: false })).toBeTruthy();
  });

  it("«Mejor valorados» orders the rows and a category by rating (not the featured ones)", async () => {
    const calls = serve();
    await renderApp(<DiscoverScreen header={null} />);
    await screen.findByText("Planes destacados");
    await fireEvent.press(screen.getByRole("radio", { name: "Mejor valorados" }));
    await waitFor(() => {
      expect(calls.some((call) => call.search.includes("order=best_rated"))).toBe(true);
    });
    expect(
      calls.some(
        (call) => call.search.includes("destacados=true") && call.search.includes("order"),
      ),
    ).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "A pie" }));
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.search.includes("categoria=a-pie") && call.search.includes("order=best_rated"),
        ),
      ).toBe(true);
    });
    expect(screen.getByRole("radio", { name: "Mejor valorados" }).props).toMatchObject({
      accessibilityState: { checked: true },
    });
  });

  it("the cards show the rating and «Plan probado»", async () => {
    const [lisboa, ...rest] = plansFixture();
    installFakeApi({
      "GET /v1/planes": () =>
        reply(200, {
          plans: [{ ...lisboa, verified: true, rating: { average: 4.86, count: 12 } }, ...rest],
          nextCursor: null,
        }),
    });
    await renderApp(<DiscoverScreen header={null} />);
    expect((await screen.findAllByText("Marta R. · 4,9 · 126 viajeros")).length).toBeGreaterThan(0);
    await fireEvent.press(
      screen.getAllByRole("button", { name: "Plan probado. Qué significa" })[0] as never,
    );
    expect(mockRouter.push).toHaveBeenCalledWith("/plan-probado");
  });

  it("the search bar opens Buscar", async () => {
    serve();
    await renderApp(<DiscoverScreen header={null} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Buscar destino" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/buscar");
  });

  it("a card opens its plan", async () => {
    serve();
    await renderApp(<DiscoverScreen header={null} />);
    const [kioto] = await screen.findAllByRole("button", { name: "Kioto en 4 días, 4 días" });
    await fireEvent.press(kioto as never);
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(2)}`);
  });

  it("a category chip filters the plans by that category", async () => {
    const calls = serve();
    await renderApp(<DiscoverScreen header={null} />);
    await fireEvent.press(await screen.findByRole("button", { name: "A pie" }));
    await waitFor(() => {
      expect(calls.some((call) => call.search.includes("categoria=a-pie"))).toBe(true);
    });
    expect(screen.getByRole("button", { name: "A pie" }).props).toMatchObject({
      accessibilityState: { selected: true },
    });
    // «Todos» vuelve a todo.
    await fireEvent.press(screen.getByRole("button", { name: "Todos" }));
    expect(await screen.findByText("Planes destacados")).toBeTruthy();
  });

  it("without a connection it says it needs one", async () => {
    await setNetwork({ online: false });
    // La raíz de la app (OfflineProvider) pausa las consultas sin red; aquí se hace a mano.
    onlineManager.setOnline(false);
    serve();
    await renderApp(<DiscoverScreen header={null} />);
    expect(await screen.findByText("Descubrir necesita conexión")).toBeTruthy();
    expect(screen.queryByText("Planes destacados")).toBeNull();
  });

  it("a failed request offers to retry", async () => {
    installFakeApi({ "GET /v1/planes": () => reply(503, { error: { code: "X", message: "" } }) });
    await renderApp(<DiscoverScreen header={null} />);
    expect(await screen.findByText("No hemos podido cargar los planes.")).toBeTruthy();
  });
});

describe("DiscoverScreen layout", () => {
  it("leaves the floating bar's room free at the bottom", async () => {
    serve();
    const { tabBarClearance, TabBarClearanceProvider } =
      jest.requireActual<typeof import("@app/ui")>("@app/ui");
    await renderApp(
      <TabBarClearanceProvider value={tabBarClearance(34)}>
        <DiscoverScreen header={null} />
      </TabBarClearanceProvider>,
    );
    await screen.findByText("Planes destacados");
    const scroll = screen.getByTestId("discover-scroll");
    const style = Object.assign(
      {},
      ...([(scroll.props as { contentContainerStyle: unknown }).contentContainerStyle]
        .flat(Infinity)
        .filter(Boolean) as object[]),
    ) as { paddingBottom?: number };
    expect(style.paddingBottom).toBe(tabBarClearance(34));
  });
});

describe("DiscoverScreen category list", () => {
  it("keeps the chips mounted while another category loads", async () => {
    let release: () => void = () => undefined;
    const calls = installFakeApi({
      "GET /v1/planes": async () => {
        if (new URLSearchParams(calls.at(-1)?.search).has("categoria")) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return reply(200, { plans: plansFixture(), nextCursor: null });
      },
    });
    await renderApp(<DiscoverScreen header={null} />);
    const chip = await screen.findByRole("button", { name: "A pie" });
    await fireEvent.press(chip);
    await waitFor(() => {
      expect(calls.some((call) => call.search.includes("categoria=a-pie"))).toBe(true);
    });
    // Mientras llega, es la misma ficha y sigue marcada.
    expect(screen.getByRole("button", { name: "A pie" })).toBe(chip);
    expect(screen.getByText("Cargando…")).toBeTruthy();
    release();
    expect(await screen.findByRole("button", { name: /^Marrakech en 3 días,/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "A pie" })).toBe(chip);
  });

  it("the list of a category loads the next page on scroll", async () => {
    const [one, two, three] = plansFixture();
    const calls = installFakeApi({
      "GET /v1/planes": () => {
        const query = new URLSearchParams(calls.at(-1)?.search);
        if (!query.has("categoria")) return reply(200, { plans: plansFixture(), nextCursor: null });
        return query.get("cursor") === null
          ? reply(200, { plans: [one, two], nextCursor: "c2" })
          : reply(200, { plans: [three], nextCursor: null });
      },
    });
    await renderApp(<DiscoverScreen header={null} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Cultura" }));
    await screen.findByRole("button", { name: "Kioto en 4 días, 4 días" });
    expect(screen.queryByRole("button", { name: "Marrakech en 3 días, 3 días" })).toBeNull();
    await fireEvent.scroll(screen.getByTestId("discover-scroll"), {
      nativeEvent: {
        contentOffset: { y: 500 },
        contentSize: { height: 800 },
        layoutMeasurement: { height: 400 },
      },
    });
    expect(await screen.findByRole("button", { name: "Marrakech en 3 días, 3 días" })).toBeTruthy();
    expect(calls.some((call) => call.search.includes("cursor=c2"))).toBe(true);
  });
});
