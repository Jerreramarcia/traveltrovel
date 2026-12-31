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
  it("says «Foto de <autor del plan> · <mes>», the place and the position, and «Denunciar foto»", async () => {
    serve();
    await renderApp(<PlanViewerScreen planId={planId(1)} mediaId={mediaId(1)} />);
    expect(await screen.findByText("Foto de Rui P. · octubre")).toBeTruthy();
    expect(screen.getByText("1 / 6 · Día 1")).toBeTruthy();
    expect(screen.getByText("Café en Baixa")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Denunciar foto" })).toBeTruthy();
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

  it("opens the photos of a review: «Foto de <quien reseña> · <mes del viaje>», without «Ver el lugar»", async () => {
    serve();
    const photo = (id: string) => ({
      id,
      kind: "photo" as const,
      source: { uri: `http://api.test/v1/resenas/r1/fotos/${id}/preview` },
      image: { uri: `http://api.test/v1/resenas/r1/fotos/${id}/main` },
    });
    await renderApp(
      <PlanViewerScreen
        planId={planId(1)}
        mediaId="m2"
        review={{
          loading: false,
          author: "Lucía P.",
          month: "oct 2026",
          media: [photo("m1"), photo("m2")],
        }}
      />,
    );
    expect(await screen.findByText("Foto de Lucía P. · oct 2026")).toBeTruthy();
    expect(screen.getByText("2 / 2")).toBeTruthy();
    expect(screen.getByTestId("viewer-photo-m2").props.source).toEqual({
      uri: "http://api.test/v1/resenas/r1/fotos/m2/main",
    });
    expect(screen.queryByRole("button", { name: "Ver el lugar" })).toBeNull();
  });

  it("a review photo that is no longer there says so and goes to the reviews", async () => {
    serve();
    await renderApp(
      <PlanViewerScreen
        planId={planId(1)}
        mediaId="m9"
        review={{ loading: false, author: null, month: null, media: [] }}
      />,
    );
    expect(await screen.findByText("Esta foto ya no está")).toBeTruthy();
    expect(screen.getByText("Puede que su autor la haya quitado de la reseña.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ver las reseñas" }));
    expect(mockRouter.replace).toHaveBeenCalledWith(`/planes/${planId(1)}/resenas`);
  });
});

describe("PlanViewerScreen · denunciar foto", () => {
  it("«Denunciar foto» opens Denunciar with the photo shown and its plan", async () => {
    serve();
    await renderApp(<PlanViewerScreen planId={planId(1)} mediaId={mediaId(2)} />, {
      signedIn: true,
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Denunciar foto" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/planes/${planId(1)}/denunciar?target=plan_media&id=${mediaId(2)}`,
    );
  });

  it("while my profile loads it does not offer to report: the photo could be mine", async () => {
    const RUI = "a3000000-0000-4000-8000-000000000077";
    installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () =>
        reply(
          200,
          planDetailFixture({
            author: {
              kind: "profile",
              name: "Rui P.",
              profileLink: { username: null, profileId: RUI },
            },
          }),
        ),
      "GET /v1/perfil/yo": () => new Promise<Response>(() => undefined),
    });
    await renderApp(<PlanViewerScreen planId={planId(1)} mediaId={mediaId(1)} />, {
      signedIn: true,
    });
    await screen.findByText(/^Foto de Rui P\./);
    expect(screen.queryByRole("button", { name: "Denunciar foto" })).toBeNull();
  });

  it("without a session it leads to «Crea tu cuenta»", async () => {
    serve();
    await renderApp(<PlanViewerScreen planId={planId(1)} mediaId={mediaId(1)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Denunciar foto" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/necesitas-cuenta?planId=${planId(1)}&accion=denunciar`,
    );
  });

  it("the photos of a review have no «Denunciar foto»: the review is reported from its menu", async () => {
    serve();
    await renderApp(
      <PlanViewerScreen
        planId={planId(1)}
        mediaId="m1"
        review={{
          loading: false,
          author: "Lucía P.",
          month: null,
          media: [{ id: "m1", kind: "photo", source: { uri: "x" }, image: { uri: "x" } }],
        }}
      />,
    );
    await screen.findByText("Foto de Lucía P.");
    expect(screen.queryByRole("button", { name: "Denunciar foto" })).toBeNull();
  });
});
