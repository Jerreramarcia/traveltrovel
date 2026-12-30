import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { resetDisk, setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../../lib/testing";
import { mediaId, planId, renderApp, stopId } from "../testing";
import { ReviewPlanScreen } from "./ReviewPlanScreen";
import { queued, reviewFixture } from "./testing";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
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

const ID = planId(1);
const ONE = `GET /v1/revision/planes/${ID}`;
const APPROVE = `POST /v1/revision/planes/${ID}/aprobar`;
const REJECT = `POST /v1/revision/planes/${ID}/rechazar`;

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

const serve = (extra: Record<string, () => Response> = {}) =>
  installFakeApi({ [ONE]: () => reply(200, reviewFixture()), ...extra });

const paint = () => renderApp(<ReviewPlanScreen planId={ID} />, { signedIn: true });
const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};
const check = async (name: string) => {
  await fireEvent.press(screen.getByRole("checkbox", { name }));
};

describe("ReviewPlanScreen", () => {
  it("enseña la nota de «Cómo llegar a la siguiente», que también se publica", async () => {
    const plan = reviewFixture();
    const travel = plan.itinerary[0]?.stops[0]?.travelToNext;
    if (travel) travel.note = "Tranvía 28 desde Martim Moniz.";
    serve({ [ONE]: () => reply(200, plan) });
    await paint();
    expect(
      await screen.findByText("Cómo llegar a la siguiente: Tranvía 28 desde Martim Moniz."),
    ).toBeTruthy();
  });

  it("enseña el plan como lo verá el viajero, con las fotos marcadas", async () => {
    serve();
    await paint();
    expect(await screen.findByText("Lisboa a pie, 1 día")).toBeTruthy();
    expect(screen.getByText("Rui P.")).toBeTruthy();
    expect(screen.getByText("Para quién es")).toBeTruthy();
    expect(screen.getByText("Lleva calzado cómodo.")).toBeTruthy();
    expect(screen.getByText("Café en Baixa")).toBeTruthy();
    expect(screen.getByText("Qué hacer en Café en Baixa.")).toBeTruthy();
    expect(screen.getByText("Pide el pastel de nata recién hecho.")).toBeTruthy();
    expect(screen.getByText("Excursión a Sintra")).toBeTruthy();
    expect(screen.getByText("Con permiso")).toBeTruthy();
    expect(screen.getByText("Difuminada")).toBeTruthy();
  });

  it("sin consejos no pinta la sección «Consejos»", async () => {
    serve({ [ONE]: () => reply(200, { ...reviewFixture(), tips: [] }) });
    await paint();
    expect(await screen.findByText("Lisboa a pie, 1 día")).toBeTruthy();
    expect(screen.queryByText("Consejos")).toBeNull();
  });

  it("las fotos van con la sesión (sin aprobar solo las ven su autor y quien revisa)", async () => {
    serve();
    await paint();
    await screen.findByText("Café en Baixa");
    const sources = screen.container
      .queryAll((node) => typeof node.props["source"] === "object" && node.props["source"] !== null)
      .map((node) => node.props["source"] as { uri?: string; headers?: Record<string, string> });
    const own = sources.filter((source) => source.uri?.includes(`/medios/${mediaId(1)}/`));
    expect(own.length).toBeGreaterThan(0);
    for (const source of own) {
      expect(source.headers).toEqual({ Authorization: "Bearer access-1" });
    }
  });

  it("«Aprobar» lo publica, lo saca de la cola y vuelve a ella", async () => {
    const calls = serve({ [APPROVE]: () => reply(200, queued(1, { status: "published" })) });
    const { client } = await paint();
    await screen.findByText("Café en Baixa");
    const queueKey = ["planes", "5b0f2a0e-0000-4000-8000-000000000001", "revision", "cola"];
    client.setQueryData(queueKey, [queued(1), queued(2)]);
    await press("Aprobar");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/revision");
    });
    expect(calls.filter((call) => call.key === APPROVE)).toHaveLength(1);
    expect(client.getQueryData<{ id: string }[]>(queueKey)?.map((plan) => plan.id)).toEqual([
      planId(2),
    ]);
  });

  it("«Rechazar» exige un motivo y manda motivos, paradas, fotos y nota", async () => {
    const calls = serve({ [REJECT]: () => reply(200, queued(1, { status: "rejected" })) });
    await paint();
    await screen.findByText("Café en Baixa");
    await press("Rechazar");
    expect(
      screen.getByRole("button", { name: "Rechazar plan" }).props["accessibilityState"],
    ).toMatchObject({ disabled: true });
    expect(screen.getByText("Elige al menos un motivo")).toBeTruthy();
    await check("Precios que faltan");
    await check("Café en Baixa");
    await check("Fotos que no parecen suyas");
    // Cada motivo marca lo suyo: la foto 2 va en el segundo.
    await fireEvent.press(
      screen.getAllByRole("checkbox", { name: "Foto 2" })[1] as ReturnType<typeof screen.getByRole>,
    );
    await fireEvent.changeText(screen.getByLabelText("Nota para el autor"), "  Falta el precio. ");
    await press("Rechazar plan");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/revision");
    });
    expect(calls.find((call) => call.key === REJECT)?.body).toEqual({
      reasons: [
        { reason: "missing_prices", stopIds: [stopId(1)] },
        { reason: "photos_not_own", mediaIds: [mediaId(2)] },
      ],
      note: "Falta el precio.",
    });
  });

  it("sin nota manda null, y un motivo desmarcado no va", async () => {
    const calls = serve({ [REJECT]: () => reply(200, queued(1, { status: "rejected" })) });
    await paint();
    await screen.findByText("Café en Baixa");
    await press("Rechazar");
    await check("Contenido copiado");
    await check("Otra cosa");
    await check("Contenido copiado");
    await press("Rechazar plan");
    await waitFor(() => {
      expect(calls.find((call) => call.key === REJECT)?.body).toEqual({
        reasons: [{ reason: "other" }],
        note: null,
      });
    });
  });

  it("si ya no está en revisión, lo dice y no sale", async () => {
    serve({ [APPROVE]: () => apiError(409, "ID_CONFLICT") });
    await paint();
    await screen.findByText("Café en Baixa");
    await press("Aprobar");
    expect(await screen.findByText("Este plan ya no está en revisión.")).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it("sin conexión no deja aprobar ni rechazar", async () => {
    serve();
    await paint();
    await screen.findByText("Café en Baixa");
    await act(async () => {
      await setNetwork({ online: false });
    });
    for (const name of ["Aprobar", "Rechazar"]) {
      expect(screen.getByRole("button", { name }).props["accessibilityState"]).toMatchObject({
        disabled: true,
      });
    }
  });

  it("un plan que no se puede revisar se dice", async () => {
    installFakeApi({ [ONE]: () => apiError(404, "NOT_FOUND") });
    await paint();
    expect(await screen.findByText("Este plan no está disponible")).toBeTruthy();
  });
});
