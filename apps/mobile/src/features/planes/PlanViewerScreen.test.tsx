import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { apiBaseUrl } from "../../lib/api";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { PlanViewerScreen } from "./PlanViewerScreen";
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
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  resetDisk();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

function serve(plan = planDetailFixture()) {
  installFakeApi({ [`GET /v1/planes/${planId(1)}`]: () => reply(200, plan) });
}

describe("PlanViewerScreen", () => {
  it("says «Foto de <autor del plan> · <mes>», the place and the position, with no report button", async () => {
    serve();
    await renderApp(<PlanViewerScreen planId={planId(1)} mediaId={mediaId(1)} />);
    expect(await screen.findByText("Foto de Rui P. · octubre")).toBeTruthy();
    expect(screen.getByText("1 / 6 · Día 1")).toBeTruthy();
    expect(screen.getByText("Café en Baixa")).toBeTruthy();
    expect(screen.queryByText(/Denunciar/)).toBeNull();
    expect(screen.queryByLabelText(/Compartir/)).toBeNull();
    const image = screen.getByTestId(`viewer-photo-${mediaId(1)}`);
    expect(image.props.source).toEqual({
      uri: `http://api.test/v1/planes/${planId(1)}/medios/${mediaId(1)}/imagen`,
    });
  });

  it("without a date it says only «Foto de <autor del plan>»", async () => {
    serve(planDetailFixture({ checkedOn: null }));
    await renderApp(<PlanViewerScreen planId={planId(1)} mediaId={mediaId(1)} />);
    expect(await screen.findByText("Foto de Rui P.")).toBeTruthy();
  });

  it("opens on the chosen medium and a video shows its cover with the play button", async () => {
    serve();
    await renderApp(<PlanViewerScreen planId={planId(1)} mediaId={mediaId(6)} />);
    expect(await screen.findByText("Vídeo de Rui P. · octubre")).toBeTruthy();
    expect(screen.getByText("6 / 6 · Día 1")).toBeTruthy();
    expect(screen.getByTestId(`viewer-video-${mediaId(6)}-poster`).props.source).toEqual({
      uri: `http://api.test/v1/planes/${planId(1)}/medios/${mediaId(6)}/portada`,
    });
    expect(screen.getByRole("button", { name: "Reproducir vídeo" })).toBeTruthy();
  });

  it("«Ver el lugar» opens the stop card and «Cerrar» goes back", async () => {
    serve();
    await renderApp(<PlanViewerScreen planId={planId(1)} mediaId={mediaId(4)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ver el lugar" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/parada/${stopId(2)}`);
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("a medium that is no longer in the plan says so", async () => {
    serve();
    await renderApp(<PlanViewerScreen planId={planId(1)} mediaId={mediaId(99)} />);
    expect(await screen.findByText("Esta foto ya no está")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ver las fotos" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
