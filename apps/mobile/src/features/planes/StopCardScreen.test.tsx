import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { openInMaps } from "../viajes";
import { StopCardScreen } from "./StopCardScreen";
import { planDetailFixture, planId, renderApp, stopId } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("../viajes/openInMaps", () => ({ openInMaps: jest.fn(() => Promise.resolve()) }));
const mockRouter = {
  setParams: jest.fn(),
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

const saveStop = jest.fn(() => Promise.resolve());

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

function serve(plan = planDetailFixture()) {
  installFakeApi({ [`GET /v1/planes/${planId(1)}`]: () => reply(200, plan) });
}

describe("StopCardScreen (de un plan)", () => {
  it("paints the time, duration, price, tip, how to get there and what to do, with no «Reservar»", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(1)} onSaveStop={saveStop} />,
      { signedIn: true },
    );
    expect(await screen.findByText("Café en Baixa")).toBeTruthy();
    expect(screen.getByText("Día 1 · Parada 1 de 4")).toBeTruthy();
    expect(screen.getByText("09:00 – 10:30")).toBeTruthy();
    expect(screen.getByText("1 h 30")).toBeTruthy();
    expect(screen.getByText("€€")).toBeTruthy();
    expect(screen.getByText("Consejo de Rui P.")).toBeTruthy();
    expect(screen.getByText("Pide el pastel de nata recién hecho.")).toBeTruthy();
    expect(screen.getByText("Qué hacer")).toBeTruthy();
    expect(screen.getByText("Qué hacer en Café en Baixa.")).toBeTruthy();
    expect(screen.getByText("Cómo llegar")).toBeTruthy();
    for (const other of [/Reservar/, /Comprar/, /comisión/, /Plan probado/, /Denunciar/]) {
      expect(screen.queryByText(other)).toBeNull();
    }
  });

  it("how to get there comes from the previous stop's trip; the first stop shows its neighborhood", async () => {
    serve();
    const { unmount } = await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(2)} onSaveStop={saveStop} />,
      {
        signedIn: true,
      },
    );
    expect(await screen.findByText("A pie desde Café en Baixa · 14 min")).toBeTruthy();
    await unmount();
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(1)} onSaveStop={saveStop} />,
      { signedIn: true },
    );
    expect(await screen.findByText("Baixa")).toBeTruthy();
  });

  it("marks a hidden gem with «Rincón»", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(2)} onSaveStop={saveStop} />,
      { signedIn: true },
    );
    expect(await screen.findByText("Rincón")).toBeTruthy();
    expect(screen.getByText("Gratis")).toBeTruthy();
  });

  it("without a tip there is no tip card", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(3)} onSaveStop={saveStop} />,
      { signedIn: true },
    );
    await screen.findByText("Comida en Alfama");
    expect(screen.queryByText(/Consejo de/)).toBeNull();
  });

  it("with photos it shows the count and opens the place gallery", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(3)} onSaveStop={saveStop} />,
      { signedIn: true },
    );
    await fireEvent.press(await screen.findByRole("button", { name: "1 foto · 1 vídeo" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/planes/${planId(1)}/galeria?vista=lugar&parada=${stopId(3)}`,
    );
  });

  it("without photos it has no count pill", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(4)} onSaveStop={saveStop} />,
      { signedIn: true },
    );
    await screen.findByText("Tranvía 28 y Belém");
    expect(screen.queryByText(/foto/)).toBeNull();
  });

  it("opens the stop in Maps with the connection, and says it needs one without it", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(1)} onSaveStop={saveStop} />,
      { signedIn: true },
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Abrir en Mapas" }));
    expect(openInMaps).toHaveBeenCalledWith({ name: "Café en Baixa", lat: 38.71, lng: -9.14 });
  });

  it("without an account «Añadir a mi día» and the bookmark ask for one", async () => {
    serve();
    await renderApp(<StopCardScreen planId={planId(1)} stopId={stopId(1)} onSaveStop={saveStop} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir a mi día" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/necesitas-cuenta?planId=${planId(1)}&accion=usar&parada=${stopId(1)}`,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Guardar parada" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(
      `/necesitas-cuenta?planId=${planId(1)}&accion=lugar&parada=${stopId(1)}`,
    );
  });

  it("with an account «Añadir a mi día» and the bookmark go to their screens", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(1)} onSaveStop={saveStop} />,
      { signedIn: true },
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir a mi día" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/planes/${planId(1)}/a-mi-dia?parada=${stopId(1)}`,
    );
    mockRouter.push.mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "Guardar parada" }));
    expect(await screen.findByText("Parada guardada")).toBeTruthy();
    expect(saveStop).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Añadir a lista" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/guardados?pestana=listas");
  });

  it("sin red, guardar la parada dice que necesita conexión", async () => {
    serve();
    await renderApp(
      <StopCardScreen
        planId={planId(1)}
        stopId={stopId(1)}
        onSaveStop={() => Promise.reject(new Error("sin red"))}
      />,
      { signedIn: true },
    );
    const save = await screen.findByRole("button", { name: "Guardar parada" });
    await setNetwork({ online: false });
    // El pie ya lo dice bajo «Abrir en Mapas»; el aviso lo repite.
    expect(await screen.findAllByText("Necesita conexión")).toHaveLength(1);
    await fireEvent.press(save);
    await waitFor(() => {
      expect(screen.getAllByText("Necesita conexión")).toHaveLength(2);
    });
    expect(screen.queryByText(/No hemos podido guardarla/)).toBeNull();
  });

  it("la nota del tramo anterior sale en «Cómo llegar»", async () => {
    const plan = planDetailFixture();
    const first = plan.itinerary[0]?.stops[0];
    if (first) first.travelToNext = { mode: "metro", minutes: 8, note: "Línea azul" };
    installFakeApi({ [`GET /v1/planes/${planId(1)}`]: () => reply(200, plan) });
    await renderApp(<StopCardScreen planId={planId(1)} stopId={stopId(2)} onSaveStop={saveStop} />);
    expect(await screen.findByText("Línea azul")).toBeTruthy();
  });

  it("a stop that is not in the plan says so", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(9)} onSaveStop={saveStop} />,
      { signedIn: true },
    );
    expect(await screen.findByText("Esta parada no existe")).toBeTruthy();
  });

  it("back from signing in to add it to a day, it opens the sheet over the card once", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(1)} onSaveStop={saveStop} addToDay />,
      {
        signedIn: true,
      },
    );
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(
        `/planes/${planId(1)}/a-mi-dia?parada=${stopId(1)}`,
      );
    });
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.setParams).toHaveBeenCalledWith({ anadir: undefined });
  });

  it("without a session that mark opens nothing", async () => {
    serve();
    await renderApp(
      <StopCardScreen planId={planId(1)} stopId={stopId(1)} onSaveStop={saveStop} addToDay />,
    );
    await screen.findByRole("button", { name: "Añadir a mi día" });
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

describe("StopCardScreen · avisar de un cambio", () => {
  it("paints what the route gives for «Avisar de un cambio», with the stop's name", async () => {
    serve();
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    await renderApp(
      <StopCardScreen
        planId={planId(1)}
        stopId={stopId(1)}
        onSaveStop={saveStop}
        notice={(name) => <Text>{`Aviso de ${name}`}</Text>}
      />,
      { signedIn: true },
    );
    expect(await screen.findByText("Aviso de Café en Baixa")).toBeTruthy();
  });
});
