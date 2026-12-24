import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { PlanWithPhotosScreen } from "./PlanWithPhotosScreen";
import { mediaId, planDetailFixture, planId, renderApp, stopId } from "./testing";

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
  onlineManager.setOnline(true);
});

function serve(plan = planDetailFixture()) {
  installFakeApi({ [`GET /v1/planes/${planId(1)}`]: () => reply(200, plan) });
}

function twoDays() {
  const base = planDetailFixture();
  const first = base.itinerary[0] as (typeof base.itinerary)[number];
  return planDetailFixture({
    days: 2,
    itinerary: [
      first,
      {
        day: 2,
        title: "Sintra",
        excursion: null,
        stops: [
          {
            ...(first.stops[0] as (typeof first.stops)[number]),
            id: stopId(7),
            name: "Palacio da Pena",
            tip: null,
          },
        ],
      },
    ],
  });
}

describe("PlanWithPhotosScreen", () => {
  it("shows the plan, the day and each stop with its photos, tip and the way to the next", async () => {
    serve();
    await renderApp(<PlanWithPhotosScreen planId={planId(1)} />);
    expect(await screen.findByText("Plan de Rui P.")).toBeTruthy();
    expect(screen.getByText("Lisboa a pie, 1 día")).toBeTruthy();
    expect(screen.getByText("Día 1 · Alfama y Belém")).toBeTruthy();
    expect(screen.getByText("4 paradas · 5 fotos y 1 vídeo")).toBeTruthy();
    expect(screen.getByText("Café en Baixa")).toBeTruthy();
    expect(screen.getByText("09:00")).toBeTruthy();
    expect(screen.getAllByText("1 h 30 · €€")).toHaveLength(3);
    expect(screen.getByText("1 h 30 · gratis")).toBeTruthy();
    expect(screen.getByText("Pide el pastel de nata recién hecho.")).toBeTruthy();
    // Una parada con tres fotos lleva su «1 / 3».
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect(screen.getByText("14 min a pie")).toBeTruthy();
    expect(screen.getByText("20 min en tranvía")).toBeTruthy();
  });

  it("a stop opens its card and a photo opens the viewer", async () => {
    serve();
    await renderApp(<PlanWithPhotosScreen planId={planId(1)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Abrir Comida en Alfama" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/parada/${stopId(3)}`);
    await fireEvent.press(screen.getAllByLabelText("Foto")[0] as never);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/planes/${planId(1)}/foto/${mediaId(1)}`);
  });

  it("«Compacto» goes back to the plan", async () => {
    serve();
    await renderApp(<PlanWithPhotosScreen planId={planId(1)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Compacto" }));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Con fotos" }).props).toMatchObject({
      accessibilityState: { selected: true },
    });
  });

  it("with several days it has a tab per day and changes the stops", async () => {
    serve(twoDays());
    await renderApp(<PlanWithPhotosScreen planId={planId(1)} />);
    await screen.findByText("Café en Baixa");
    await fireEvent.press(screen.getByRole("tab", { name: "Día 2" }));
    expect(screen.getByText("Día 2 · Sintra")).toBeTruthy();
    expect(screen.getByText("Palacio da Pena")).toBeTruthy();
    expect(screen.queryByText("Café en Baixa")).toBeNull();
  });

  it("with one day there are no tabs", async () => {
    serve();
    await renderApp(<PlanWithPhotosScreen planId={planId(1)} />);
    await screen.findByText("Café en Baixa");
    expect(screen.queryByRole("tab")).toBeNull();
  });
});
