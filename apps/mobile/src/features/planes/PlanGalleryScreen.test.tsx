import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, within } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { openInMaps } from "../viajes";
import { PlanGalleryScreen } from "./PlanGalleryScreen";
import { mediaId, planDetailFixture, planId, renderApp, stopId } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("../viajes/openInMaps", () => ({ openInMaps: jest.fn(() => Promise.resolve()) }));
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

describe("PlanGalleryScreen", () => {
  it("groups the photos and videos by day, in the order of the itinerary", async () => {
    serve();
    await renderApp(<PlanGalleryScreen planId={planId(1)} view="dia" />);
    expect(await screen.findByText("Fotos y vídeos")).toBeTruthy();
    expect(screen.getByText("Lisboa a pie, 1 día")).toBeTruthy();
    expect(
      screen.getByText("5 fotos y 1 vídeo de Rui P., ordenados como el itinerario."),
    ).toBeTruthy();
    expect(screen.getByText("Día 1 · Alfama y Belém")).toBeTruthy();
    expect(screen.getByText("5 fotos · 1 vídeo")).toBeTruthy();
    expect(screen.getAllByLabelText("Foto")).toHaveLength(5);
    expect(screen.getAllByLabelText("Vídeo")).toHaveLength(1);
    expect(screen.getByText("0:24")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Por día" }).props).toMatchObject({
      accessibilityState: { selected: true },
    });
  });

  it("groups by place with the name of each stop, and a place opens its own gallery", async () => {
    serve();
    await renderApp(<PlanGalleryScreen planId={planId(1)} view="dia" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Por lugar" }));
    expect(screen.getByText("Café en Baixa")).toBeTruthy();
    expect(screen.getByText("Miradouro da Graça")).toBeTruthy();
    expect(screen.getByText("3 fotos")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Abrir el lugar Comida en Alfama" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/planes/${planId(1)}/galeria?vista=lugar&parada=${stopId(3)}`,
    );
  });

  it("the videos tab only lists the videos", async () => {
    serve();
    await renderApp(<PlanGalleryScreen planId={planId(1)} view="videos" />);
    await screen.findByText("Fotos y vídeos");
    expect(screen.queryAllByLabelText("Foto")).toHaveLength(0);
    expect(screen.getAllByLabelText("Vídeo")).toHaveLength(1);
  });

  it("a photo opens the viewer", async () => {
    serve();
    await renderApp(<PlanGalleryScreen planId={planId(1)} view="dia" />);
    await fireEvent.press((await screen.findAllByLabelText("Foto"))[1] as never);
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/foto/${mediaId(2)}`);
  });

  it("the gallery of a place shows its position, count, carousel, tip and the map", async () => {
    serve();
    await renderApp(<PlanGalleryScreen planId={planId(1)} view="lugar" stopId={stopId(1)} />);
    expect(await screen.findByText("Café en Baixa")).toBeTruthy();
    expect(screen.getByText("Día 1 · Parada 1 de 4")).toBeTruthy();
    expect(screen.getByText("3 fotos de Rui P.")).toBeTruthy();
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect(screen.getByText("Consejo de Rui P.")).toBeTruthy();
    expect(screen.getByText("Pide el pastel de nata recién hecho.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ver la parada en el mapa" }));
    expect(openInMaps).toHaveBeenCalledWith({ name: "Café en Baixa", lat: 38.71, lng: -9.14 });
  });

  it("a thumbnail of the place gallery goes to its medium, and pressing it again opens the viewer", async () => {
    serve();
    await renderApp(<PlanGalleryScreen planId={planId(1)} view="lugar" stopId={stopId(3)} />);
    await screen.findByText("Comida en Alfama");
    expect(screen.getByText("1 foto y 1 vídeo de Rui P.")).toBeTruthy();
    const thumbs = within(screen.getByTestId("place-thumbs"));
    await fireEvent.press(thumbs.getAllByLabelText("Vídeo")[0] as never);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.getByText("2 / 2")).toBeTruthy();
    await fireEvent.press(thumbs.getAllByLabelText("Vídeo")[0] as never);
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/foto/${mediaId(6)}`);
  });

  it("says so when the plan has no photos", async () => {
    serve(planDetailFixture({ media: [], cover: null }));
    await renderApp(<PlanGalleryScreen planId={planId(1)} view="dia" />);
    expect(await screen.findByText("Este plan aún no tiene fotos ni vídeos.")).toBeTruthy();
  });
});
