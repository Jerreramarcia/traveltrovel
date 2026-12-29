import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { PlanScreen } from "./PlanScreen";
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
  return installFakeApi({ [`GET /v1/planes/${planId(1)}`]: () => reply(200, plan) });
}

describe("PlanScreen", () => {
  it("quien revisa puede destacar un plan publicado y quitarlo de destacados", async () => {
    let featured = false;
    const calls = installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture({ featured })),
      "GET /v1/revision/planes": () => reply(200, { plans: [] }),
      [`POST /v1/revision/planes/${planId(1)}/destacar`]: () => {
        featured = !featured;
        return reply(200, {});
      },
    });
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Destacar" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Quitar de destacados" }));
    expect(await screen.findByRole("button", { name: "Destacar" })).toBeTruthy();
    expect(calls.filter((call) => call.key.endsWith("/destacar")).map((call) => call.body)).toEqual(
      [{ featured: true }, { featured: false }],
    );
  });

  it("si al destacar el plan ya no está publicado, lo dice así", async () => {
    installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture()),
      "GET /v1/revision/planes": () => reply(200, { plans: [] }),
      [`POST /v1/revision/planes/${planId(1)}/destacar`]: () =>
        reply(409, { error: { code: "ID_CONFLICT", message: "" } }),
    });
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Quitar de destacados" }));
    expect(await screen.findByText("Este plan ya no está publicado.")).toBeTruthy();
    expect(screen.queryByText("Este plan ya no está en revisión.")).toBeNull();
  });

  it("a quien no revisa no le ofrece destacar", async () => {
    const calls = serve();
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    await waitFor(() => {
      expect(calls.some((call) => call.key === "GET /v1/revision/planes")).toBe(true);
    });
    expect(screen.queryByRole("button", { name: "Destacar" })).toBeNull();
  });

  it("paints the title, author, days, stops, price level and pace, and the texts of the plan", async () => {
    serve();
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Lisboa a pie, 1 día")).toBeTruthy();
    expect(screen.getByText("Rui P.")).toBeTruthy();
    expect(screen.getByText("Creador · 12 viajeros")).toBeTruthy();
    expect(screen.getByText("1 día")).toBeTruthy();
    expect(screen.getByText("4 paradas")).toBeTruthy();
    // El nivel de precio del plan es el más repetido entre las paradas de pago (y sus filas lo repiten).
    expect(screen.getAllByText("€€").length).toBeGreaterThan(0);
    expect(screen.getByText("precio orientativo")).toBeTruthy();
    expect(screen.getByText("Equilibrado")).toBeTruthy();
    expect(screen.getByText("Un día andando por Lisboa: de Baixa a Belém sin prisa.")).toBeTruthy();
    expect(screen.getByText("Para quién es")).toBeTruthy();
    expect(
      screen.getByText("Quien llega por primera vez y quiere verlo todo andando."),
    ).toBeTruthy();
    expect(screen.getByText("Mejor época")).toBeTruthy();
    expect(screen.getByText("De abril a junio.")).toBeTruthy();
    expect(screen.getByText("Presupuesto")).toBeTruthy();
    expect(screen.getByText("≈ 60 € al día")).toBeTruthy();
    expect(screen.getByText("Consejos")).toBeTruthy();
    expect(screen.getByText("Lleva calzado cómodo.")).toBeTruthy();
  });

  it("hides the budget when the plan has none", async () => {
    serve(planDetailFixture({ budgetPerDayEur: null }));
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    expect(screen.queryByText("Presupuesto")).toBeNull();
  });

  it("lists «Qué incluye» with what is true: the photos only when the plan has them", async () => {
    serve();
    const { unmount } = await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Qué incluye")).toBeTruthy();
    expect(screen.getByText("Itinerario completo con horarios y mapa")).toBeTruthy();
    expect(screen.getByText("Fotos y vídeos de quien lo hizo")).toBeTruthy();
    // Lo que el boceto da de otra fase no se pinta.
    expect(screen.queryByText(/Enlaces de reserva/)).toBeNull();
    expect(screen.queryByText(/Ajuste a tus fechas/)).toBeNull();
    expect(screen.queryByText(/pago/)).toBeNull();
    await unmount();
    serve(planDetailFixture({ media: [], cover: null }));
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Qué incluye");
    expect(screen.queryByText("Fotos y vídeos de quien lo hizo")).toBeNull();
  });

  it("paints the itinerary with its excursion and the «Rincón» label, and no prices of other phases", async () => {
    serve();
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Día 1 · Alfama y Belém")).toBeTruthy();
    expect(screen.getByText("09:00")).toBeTruthy();
    expect(screen.getByText("Café en Baixa")).toBeTruthy();
    expect(screen.getByText("Miradouro da Graça")).toBeTruthy();
    expect(screen.getByText("Rincón")).toBeTruthy();
    expect(screen.getAllByText("Gratis")).toHaveLength(1);
    expect(screen.getByText("Excursión a Sintra")).toBeTruthy();
    expect(screen.getByText("40 min en tren por trayecto")).toBeTruthy();
    expect(screen.getByText("Palacios entre la niebla, a 40 minutos de Lisboa.")).toBeTruthy();
    for (const other of [/Comprar/, /Reservar/, /reseñas/, /Plan probado/, /Encaja/]) {
      expect(screen.queryByText(other)).toBeNull();
    }
  });

  it("a stop row opens its card", async () => {
    serve();
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Abrir Café en Baixa" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/parada/${stopId(1)}`);
  });

  it("without photos the cover shows the city", async () => {
    serve(planDetailFixture({ media: [], cover: null }));
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Lisboa")).toBeTruthy();
    expect(screen.queryByText("Fotos y vídeos")).toBeNull();
    expect(screen.queryByText("Ver con fotos")).toBeNull();
  });

  it("shows the photo strip with «+N», and opens the gallery, a photo and the view with photos", async () => {
    serve();
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Fotos y vídeos")).toBeTruthy();
    expect(screen.getByText("+3")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ver todo" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/galeria`);
    await fireEvent.press(screen.getAllByLabelText("Foto")[0] as never);
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/foto/${mediaId(1)}`);
    await fireEvent.press(screen.getByRole("button", { name: "Ver con fotos" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/con-fotos`);
  });

  it("without an account: the notice and «Crear cuenta para guardarlo» go to the account screen", async () => {
    serve();
    await renderApp(<PlanScreen planId={planId(1)} />);
    expect(
      await screen.findByText("Estás explorando sin cuenta. Puedes leer los planes gratis."),
    ).toBeTruthy();
    expect(screen.queryByText("Guardar en mis planes")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Crear cuenta para guardarlo" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/necesitas-cuenta?planId=${planId(1)}&accion=guardar`,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Guardar plan" }));
    expect(mockRouter.push).toHaveBeenCalledTimes(2);
  });

  it("with an account there is no notice and the button saves the plan", async () => {
    serve();
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    expect(screen.queryByText(/explorando sin cuenta/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Guardar en mis planes" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/guardado`);
  });

  it("«Añadir a un viaje» uses the plan (without an account, asking for one first)", async () => {
    serve();
    const view = await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir a un viaje" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/planes/${planId(1)}/usar`);
    await view.unmount();
    await renderApp(<PlanScreen planId={planId(1)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir a un viaje" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(
      `/necesitas-cuenta?planId=${planId(1)}&accion=usar`,
    );
  });

  it("a plan its author hid says so", async () => {
    serve(planDetailFixture({ hiddenByAuthor: true }));
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    expect(
      await screen.findByText(
        "Su autor ha retirado este plan. Sigues viéndolo porque lo guardaste o lo hiciste tú.",
      ),
    ).toBeTruthy();
  });

  it("a starter plan shows its author without «Creador»", async () => {
    serve(planDetailFixture({ author: { kind: "app", name: "TravelTrovel" }, uses: 0, media: [] }));
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("TravelTrovel")).toBeTruthy();
    expect(screen.getByText("Plan de partida")).toBeTruthy();
  });

  it("says it needs a connection when offline and not loaded", async () => {
    serve();
    await setNetwork({ online: false });
    onlineManager.setOnline(false);
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("El plan necesita conexión")).toBeTruthy();
    expect(screen.getByText("Conéctate para ver el plan.")).toBeTruthy();
  });

  it("a plan that does not exist says so and goes back to Descubrir", async () => {
    installFakeApi({});
    await renderApp(<PlanScreen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Este plan no está disponible")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ver planes" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/descubrir");
  });
});
