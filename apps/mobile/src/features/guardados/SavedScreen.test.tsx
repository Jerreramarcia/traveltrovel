import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { SavedScreen } from "./SavedScreen";
import {
  listSummaryFixture,
  listId,
  placeFixture,
  placeId,
  planFixture,
  planId,
  renderApp,
} from "./testing";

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
  dismissTo: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  await setNetwork({ online: true });
});

const plans = [
  planFixture(1, {
    title: "Lisboa en 3 días",
    author: { kind: "profile", name: "Marta R.", profileLink: null },
  }),
  planFixture(2, { title: "Kioto en 4 días", city: "Kioto" }),
];

function serve({
  saved = plans,
  places = [placeFixture(1)],
  lists = [listSummaryFixture(1)],
} = {}) {
  let current = saved;
  let currentPlaces = places;
  return installFakeApi({
    "GET /v1/guardados/planes": () => reply(200, { plans: current }),
    "GET /v1/guardados/lugares": () => reply(200, { places: currentPlaces }),
    "GET /v1/guardados/listas": () => reply(200, { lists }),
    ...Object.fromEntries(
      saved.map((plan) => [
        `DELETE /v1/guardados/planes/${plan.id}`,
        () => {
          current = current.filter((candidate) => candidate.id !== plan.id);
          return reply(204);
        },
      ]),
    ),
    ...Object.fromEntries(
      places.map((place) => [
        `DELETE /v1/guardados/lugares/${place.id}`,
        () => {
          currentPlaces = currentPlaces.filter((candidate) => candidate.id !== place.id);
          return reply(204);
        },
      ]),
    ),
  });
}

describe("SavedScreen layout", () => {
  it("leaves the floating bar's room free at the bottom", async () => {
    serve();
    const { tabBarClearance, TabBarClearanceProvider } =
      jest.requireActual<typeof import("@app/ui")>("@app/ui");
    await renderApp(
      <TabBarClearanceProvider value={tabBarClearance(34)}>
        <SavedScreen />
      </TabBarClearanceProvider>,
      { signedIn: true },
    );
    await screen.findByText("2 planes guardados");
    const scroll = screen.getByTestId("saved-scroll").props as { contentContainerStyle: unknown };
    const style = Object.assign(
      {},
      ...([scroll.contentContainerStyle].flat(Infinity).filter(Boolean) as object[]),
    ) as { paddingBottom?: number };
    expect(style.paddingBottom).toBe(tabBarClearance(34));
  });
});

describe("SavedScreen", () => {
  it("has the tabs Planes, Lugares and Listas, and starts on the saved plans with their count", async () => {
    serve();
    await renderApp(<SavedScreen />, { signedIn: true });
    expect(await screen.findByText("2 planes guardados")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Planes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lugares" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Listas" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Lisboa en 3 días,/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Kioto en 4 días,/ })).toBeTruthy();
  });

  it("opens a saved plan", async () => {
    serve();
    await renderApp(<SavedScreen />, { signedIn: true });
    await fireEvent.press(await screen.findByTestId(`plan-card-${planId(1)}`));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}`);
  });

  it("the filled bookmark takes a plan out of the saved ones", async () => {
    const calls = serve();
    await renderApp(<SavedScreen />, { signedIn: true });
    await fireEvent.press(
      await screen.findByRole("button", { name: "Quitar Lisboa en 3 días de guardados" }),
    );
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /^Lisboa en 3 días,/ })).toBeNull();
    });
    expect(calls.map((call) => call.key)).toContain(`DELETE /v1/guardados/planes/${planId(1)}`);
    expect(await screen.findByText("1 plan guardado")).toBeTruthy();
  });

  it("when taking a plan or a place out fails it says so, and the notice goes away on success", async () => {
    let failing = true;
    installFakeApi({
      "GET /v1/guardados/planes": () => reply(200, { plans }),
      "GET /v1/guardados/lugares": () => reply(200, { places: [placeFixture(1)] }),
      "GET /v1/guardados/listas": () => reply(200, { lists: [] }),
      [`DELETE /v1/guardados/planes/${planId(1)}`]: () =>
        failing ? reply(500, { error: { code: "INTERNAL", message: "" } }) : reply(204),
      [`DELETE /v1/guardados/lugares/${placeId(1)}`]: () =>
        reply(500, { error: { code: "INTERNAL", message: "" } }),
    });
    await renderApp(<SavedScreen />, { signedIn: true });
    await fireEvent.press(
      await screen.findByRole("button", { name: "Quitar Lisboa en 3 días de guardados" }),
    );
    expect(await screen.findByText(/No hemos podido quitarlo de guardados/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Lisboa en 3 días,/ })).toBeTruthy();

    failing = false;
    await fireEvent.press(
      screen.getByRole("button", { name: "Quitar Lisboa en 3 días de guardados" }),
    );
    await waitFor(() => {
      expect(screen.queryByText(/No hemos podido quitarlo de guardados/)).toBeNull();
    });

    await fireEvent.press(screen.getByRole("button", { name: "Lugares" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Quitar .* de guardados$/ }));
    expect(await screen.findByText(/No hemos podido quitarlo de guardados/)).toBeTruthy();
  });

  it("with no saved plans it says so", async () => {
    serve({ saved: [] });
    await renderApp(<SavedScreen />, { signedIn: true });
    expect(await screen.findByText("Aún no has guardado planes")).toBeTruthy();
  });

  it("Lugares shows the saved places, opens their plan and takes one out", async () => {
    const calls = serve({ places: [placeFixture(1, { name: "Mercado de Nishiki" })] });
    await renderApp(<SavedScreen />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Lugares" }));
    expect(await screen.findByText("Mercado de Nishiki")).toBeTruthy();
    expect(screen.getByText("Gion · Mercado")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Mercado de Nishiki/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(2)}`);
    await fireEvent.press(
      screen.getByRole("button", { name: "Quitar Mercado de Nishiki de guardados" }),
    );
    await waitFor(() => {
      expect(screen.queryByText("Mercado de Nishiki")).toBeNull();
    });
    expect(calls.map((call) => call.key)).toContain(`DELETE /v1/guardados/lugares/${placeId(1)}`);
  });

  it("Listas shows the lists, opens one, and «Nueva lista» goes to the form", async () => {
    serve({
      lists: [
        listSummaryFixture(1, { name: "Para Lisboa", itemCount: 7 }),
        listSummaryFixture(2, {
          name: "Japón con Ana",
          visibility: "trip",
          tripId: "t",
          itemCount: 0,
        }),
      ],
    });
    await renderApp(<SavedScreen />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Listas" }));
    expect(await screen.findByText("Para Lisboa")).toBeTruthy();
    expect(screen.getByText("7 elementos")).toBeTruthy();
    expect(screen.getByText("Vacía · De grupo")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Para Lisboa/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/guardados/listas/${listId(1)}`);
    await fireEvent.press(screen.getByRole("button", { name: "Nueva lista" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/guardados/listas/nueva");
  });

  it("can start on another tab (a link to Lugares or Listas)", async () => {
    serve();
    await renderApp(<SavedScreen initialTab="lugares" />, { signedIn: true });
    expect(await screen.findByText("Lugar 1")).toBeTruthy();
    // En Lugares y Listas hay «Volver» a la pestaña de planes.
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(await screen.findByText("2 planes guardados")).toBeTruthy();
  });

  it("a public list says «Pública», not «Solo yo»", async () => {
    serve({ lists: [listSummaryFixture(1, { visibility: "public", itemCount: 2 })] });
    await renderApp(<SavedScreen initialTab="listas" />, { signedIn: true });
    await screen.findByText("Lista 1");
    expect(screen.getByText("2 elementos · Pública")).toBeTruthy();
  });

  it("when loading fails it says so and retries", async () => {
    let attempts = 0;
    installFakeApi({
      "GET /v1/guardados/planes": () =>
        ++attempts === 1
          ? reply(500, { error: { code: "INTERNAL", message: "" } })
          : reply(200, { plans }),
    });
    await renderApp(<SavedScreen />, { signedIn: true });
    expect(await screen.findByText("No hemos podido cargar tus guardados.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("2 planes guardados")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Lisboa en 3 días,/ })).toBeTruthy();
  });
});
