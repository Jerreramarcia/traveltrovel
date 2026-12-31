import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { resetDisk, setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../../lib/testing";
import { mediaId, planId, renderApp, stopId } from "../testing";
import { ReviewPlanScreen } from "./ReviewPlanScreen";
import type { ReviewPlan } from "./api";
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

  it("sin la insignia pedida no hay sección «Plan probado» y «Aprobar» va sin cuerpo", async () => {
    const calls = serve({ [APPROVE]: () => reply(200, queued(1, { status: "published" })) });
    await paint();
    await screen.findByText("Café en Baixa");
    expect(screen.queryByText("Plan probado")).toBeNull();
    await press("Aprobar");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/revision");
    });
    expect(calls.find((call) => call.key === APPROVE)?.body).toBeUndefined();
  });

  it("un plan que no se puede revisar se dice", async () => {
    installFakeApi({ [ONE]: () => apiError(404, "NOT_FOUND") });
    await paint();
    expect(await screen.findByText("Este plan no está disponible")).toBeTruthy();
  });
});

describe("ReviewPlanScreen · «Plan probado»", () => {
  const withBadge = (evidence: ReviewPlan["badge"]["evidence"] = EVIDENCE) => ({
    ...reviewFixture(),
    badge: { requested: true, current: false, evidence },
  });
  const EVIDENCE: NonNullable<ReviewPlan["badge"]["evidence"]> = {
    stops: [
      { stopId: stopId(1), name: "Café en Baixa", tripPhotos: 3, datedInTrip: 3, placedByGps: 2 },
      {
        stopId: stopId(2),
        name: "Miradouro da Graça",
        tripPhotos: 1,
        datedInTrip: 0,
        placedByGps: 0,
      },
    ],
    days: [{ dayNumber: 1, plannedMinutes: 1050, availableMinutes: 960 }],
    summary: { stopsWithEvidence: 1, totalStops: 2 },
  };
  const serveBadge = (plan = withBadge()) =>
    installFakeApi({
      [ONE]: () => reply(200, plan),
      [APPROVE]: () => reply(200, queued(1, { status: "published" })),
    });

  it("enseña el resumen, la tabla por parada y la tabla por día", async () => {
    serveBadge();
    await paint();
    expect(await screen.findByText("Plan probado")).toBeTruthy();
    expect(screen.getByText("1 de 2 paradas con fotos del viaje con fecha y lugar")).toBeTruthy();
    expect(
      screen.getByLabelText(
        "Café en Baixa: 3 fotos del viaje, 3 con fecha del viaje, 2 colocadas por la ubicación",
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        "Miradouro da Graça: 1 foto del viaje, 0 con fecha del viaje, 0 colocadas por la ubicación",
      ),
    ).toBeTruthy();
    // El día 1 no cabe: 17 h 30 planeadas en 16 h.
    expect(screen.getByLabelText("Día 1: 17 h 30 planeadas de 16 h, no cabe")).toBeTruthy();
  });

  it("no deja aprobar sin decidir la insignia y, concedida, la manda", async () => {
    const calls = serveBadge();
    await paint();
    await screen.findByText("1 de 2 paradas con fotos del viaje con fecha y lugar");
    const approve = () => screen.getByRole("button", { name: "Aprobar" });
    expect(approve().props["accessibilityState"]).toMatchObject({ disabled: true });
    expect(screen.getByText("Decide antes la insignia «Plan probado»")).toBeTruthy();
    // Rechazar el plan no depende de la insignia.
    expect(
      screen.getByRole("button", { name: "Rechazar" }).props["accessibilityState"],
    ).toMatchObject({ disabled: false });
    await fireEvent.press(screen.getByRole("radio", { name: "Conceder" }));
    expect(approve().props["accessibilityState"]).toMatchObject({ disabled: false });
    await press("Aprobar");
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/revision");
    });
    expect(calls.find((call) => call.key === APPROVE)?.body).toEqual({
      badge: { grant: true, reason: null },
    });
  });

  it("«No conceder» pide un motivo y lo manda con la decisión", async () => {
    const calls = serveBadge();
    await paint();
    await screen.findByText("1 de 2 paradas con fotos del viaje con fecha y lugar");
    await fireEvent.press(screen.getByRole("radio", { name: "No conceder" }));
    const approve = () => screen.getByRole("button", { name: "Aprobar" });
    expect(approve().props["accessibilityState"]).toMatchObject({ disabled: true });
    expect(screen.getByText("Escribe por qué no concedes la insignia")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Motivo para el autor"), "   ");
    expect(approve().props["accessibilityState"]).toMatchObject({ disabled: true });
    await fireEvent.changeText(
      screen.getByLabelText("Motivo para el autor"),
      "  Las fotos de Graça no son del viaje. ",
    );
    expect(approve().props["accessibilityState"]).toMatchObject({ disabled: false });
    await press("Aprobar");
    await waitFor(() => {
      expect(calls.find((call) => call.key === APPROVE)?.body).toEqual({
        badge: { grant: false, reason: "Las fotos de Graça no son del viaje." },
      });
    });
  });

  it("sin pruebas (el viaje ya no existe) lo dice y se puede decidir igual", async () => {
    const calls = serveBadge(withBadge(null));
    await paint();
    expect(
      await screen.findByText("No hay pruebas: el viaje del que sale el plan ya no existe."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "No conceder" }));
    await fireEvent.changeText(screen.getByLabelText("Motivo para el autor"), "Sin pruebas.");
    await press("Aprobar");
    await waitFor(() => {
      expect(calls.find((call) => call.key === APPROVE)?.body).toEqual({
        badge: { grant: false, reason: "Sin pruebas." },
      });
    });
  });

  describe("con la insignia ya concedida y sin pedirla en esta versión", () => {
    const kept = () => ({
      ...reviewFixture(),
      badge: { requested: false, current: true, evidence: null },
    });

    it("la mantiene por defecto y aprueba sin mandar la insignia", async () => {
      const calls = serveBadge(kept());
      await paint();
      expect(
        await screen.findByText("El plan tiene la insignia y esta versión no la pide."),
      ).toBeTruthy();
      expect(
        screen.getByRole("radio", { name: "Mantener la insignia" }).props["accessibilityState"],
      ).toMatchObject({ checked: true });
      expect(screen.queryByRole("radio", { name: "Conceder" })).toBeNull();
      expect(screen.queryByLabelText("Motivo para el autor")).toBeNull();
      await press("Aprobar");
      await waitFor(() => {
        expect(mockRouter.dismissTo).toHaveBeenCalledWith("/revision");
      });
      expect(calls.find((call) => call.key === APPROVE)?.body).toBeUndefined();
    });

    it("«Quitar la insignia» pide un motivo y la manda denegada", async () => {
      const calls = serveBadge(kept());
      await paint();
      await fireEvent.press(await screen.findByRole("radio", { name: "Quitar la insignia" }));
      const approve = () => screen.getByRole("button", { name: "Aprobar" });
      expect(approve().props["accessibilityState"]).toMatchObject({ disabled: true });
      expect(screen.getByText("Escribe por qué quitas la insignia")).toBeTruthy();
      await fireEvent.changeText(
        screen.getByLabelText("Motivo para el autor"),
        " Las fotos no son del viaje. ",
      );
      expect(approve().props["accessibilityState"]).toMatchObject({ disabled: false });
      await press("Aprobar");
      await waitFor(() => {
        expect(calls.find((call) => call.key === APPROVE)?.body).toEqual({
          badge: { grant: false, reason: "Las fotos no son del viaje." },
        });
      });
    });

    it("sin la insignia ni pedirla no enseña la sección", async () => {
      serveBadge({
        ...reviewFixture(),
        badge: { requested: false, current: false, evidence: null },
      });
      await paint();
      await screen.findByRole("button", { name: "Aprobar" });
      expect(screen.queryByText("Plan probado")).toBeNull();
    });
  });
});
