import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { ReportScreen } from "./ReportScreen";
import {
  LIST_ID,
  PLAN_ID,
  planReply,
  publicListFixture,
  renderApp,
  reviewFixture,
  reviewId,
  reviewListFixture,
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
// Lo que haría el navegador: con cambios sin guardar, «volver» no sale y avisa a quien lo frena.
const mockPrevent: { leave: ((event: { repeat: () => void }) => void) | null } = { leave: null };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  usePreventRemove: (on: boolean, leave: (event: { repeat: () => void }) => void) => {
    mockPrevent.leave = on ? leave : null;
    return () => {
      mockPrevent.leave = null;
    };
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  mockPrevent.leave = null;
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

const REVIEWS = `/v1/planes/${PLAN_ID}/resenas`;
const report = (over: Record<string, unknown> = {}) => ({
  id: "f7200000-0000-4000-8000-000000000001",
  targetType: "review",
  targetId: reviewId(1),
  planId: PLAN_ID,
  reason: "spam",
  text: null,
  createdAt: "2026-10-21T10:00:00.000Z",
  ...over,
});

function serve(overrides: Record<string, () => Response> = {}) {
  return installFakeApi({
    [`GET /v1/planes/${PLAN_ID}`]: () => reply(200, planReply()),
    [`GET ${REVIEWS}`]: () => reply(200, reviewListFixture([reviewFixture(1)])),
    [`GET /v1/listas/${LIST_ID}`]: () => reply(200, publicListFixture()),
    "POST /v1/denuncias": () => reply(201, report()),
    ...overrides,
  });
}

const sendButton = () => screen.getByRole("button", { name: "Enviar denuncia" });

describe("ReportScreen", () => {
  it("a review lists only the four review reasons, and without one «Enviar denuncia» is off", async () => {
    serve();
    await renderApp(<ReportScreen planId={PLAN_ID} target="review" targetId={reviewId(1)} />, {
      signedIn: true,
    });
    expect(await screen.findByRole("header", { name: "Denunciar reseña" })).toBeTruthy();
    expect(
      screen.getByText("La reseña de Ana G. sobre Kioto en 3 días. ¿Qué pasa con ella?"),
    ).toBeTruthy();
    expect(
      screen.getAllByRole("radio").map((radio) => radio.props["accessibilityLabel"] as string),
    ).toEqual(["No viajó con este plan", "Contenido ofensivo", "Spam o publicidad", "Otro motivo"]);
    expect(
      screen.getByText(
        "Una persona del equipo lo revisará. El creador no sabrá quién ha denunciado.",
      ),
    ).toBeTruthy();
    expect(sendButton()).toBeDisabled();
    expect(screen.getByText("Elige un motivo")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Spam o publicidad" }));
    expect(sendButton()).toBeEnabled();
  });

  it("a plan says its title and author and offers the five reasons of the sketch", async () => {
    serve();
    await renderApp(<ReportScreen planId={PLAN_ID} target="plan" targetId={PLAN_ID} />, {
      signedIn: true,
    });
    expect(await screen.findByRole("header", { name: "Denunciar este plan" })).toBeTruthy();
    expect(screen.getByText("Kioto en 3 días, de Marta R. ¿Qué pasa con él?")).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(screen.getByRole("radio", { name: "Información falsa o engañosa" })).toBeTruthy();
    expect(screen.getByText("Cuéntanos más (opcional)")).toBeTruthy();
  });

  it("a photo and a list have their own title and reasons", async () => {
    serve();
    const photo = await renderApp(
      <ReportScreen planId={PLAN_ID} target="plan_media" targetId={reviewId(50)} />,
      { signedIn: true },
    );
    expect(await screen.findByRole("header", { name: "Denunciar foto" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Sale alguien que no quiere salir" })).toBeTruthy();
    await photo.unmount();
    await renderApp(<ReportScreen planId={null} target="list" targetId={LIST_ID} />, {
      signedIn: true,
    });
    expect(await screen.findByRole("header", { name: "Denunciar lista" })).toBeTruthy();
    expect(screen.getByText("Roma en tres cafés, de Lucía F. ¿Qué pasa con ella?")).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
  });

  it("sending posts the reason and the text and opens «Denuncia enviada» in its place", async () => {
    const calls = serve();
    await renderApp(<ReportScreen planId={PLAN_ID} target="review" targetId={reviewId(1)} />, {
      signedIn: true,
    });
    await fireEvent.press(await screen.findByRole("radio", { name: "Otro motivo" }));
    await fireEvent.changeText(
      screen.getByLabelText("Cuéntanos más (opcional)"),
      "  Copia otra reseña  ",
    );
    await fireEvent.press(sendButton());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(
        `/planes/${PLAN_ID}/denuncia-enviada?target=review&id=${reviewId(1)}`,
      );
    });
    expect(calls.find((call) => call.key === "POST /v1/denuncias")?.body).toEqual({
      targetType: "review",
      targetId: reviewId(1),
      planId: PLAN_ID,
      reason: "other",
      text: "Copia otra reseña",
    });
    // Ya se puede salir sin preguntar.
    expect(mockPrevent.leave).toBeNull();
  });

  it("a list goes to its own «Denuncia enviada», without a plan", async () => {
    const calls = serve({
      "POST /v1/denuncias": () => reply(201, report({ targetType: "list", targetId: LIST_ID })),
    });
    await renderApp(<ReportScreen planId={null} target="list" targetId={LIST_ID} />, {
      signedIn: true,
    });
    await fireEvent.press(await screen.findByRole("radio", { name: "Spam o publicidad" }));
    await fireEvent.press(sendButton());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/listas/${LIST_ID}/denuncia-enviada`);
    });
    expect(calls.find((call) => call.key === "POST /v1/denuncias")?.body).toEqual({
      targetType: "list",
      targetId: LIST_ID,
      reason: "spam",
      text: null,
    });
  });

  it("too many reports say so and stay on the form", async () => {
    serve({
      "POST /v1/denuncias": () =>
        reply(429, { error: { code: "RATE_LIMITED", message: "", details: null } }),
    });
    await renderApp(<ReportScreen planId={PLAN_ID} target="plan" targetId={PLAN_ID} />, {
      signedIn: true,
    });
    await fireEvent.press(await screen.findByRole("radio", { name: "Spam o publicidad" }));
    await fireEvent.press(sendButton());
    expect(
      await screen.findByText("Has enviado muchas denuncias seguidas. Prueba dentro de un rato."),
    ).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("leaving with a reason chosen asks first", async () => {
    serve();
    await renderApp(<ReportScreen planId={PLAN_ID} target="plan" targetId={PLAN_ID} />, {
      signedIn: true,
    });
    await screen.findByRole("header", { name: "Denunciar este plan" });
    expect(mockPrevent.leave).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "Spam o publicidad" }));
    expect(mockPrevent.leave).not.toBeNull();
  });

  it("without a session it goes to «Crea tu cuenta»", async () => {
    serve();
    await renderApp(<ReportScreen planId={PLAN_ID} target="plan" targetId={PLAN_ID} />);
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(
        `/necesitas-cuenta?planId=${PLAN_ID}&accion=denunciar`,
      );
    });
  });
});
