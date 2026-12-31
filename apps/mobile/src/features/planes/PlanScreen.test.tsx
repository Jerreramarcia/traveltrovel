import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { PlanRating, PlanReviews } from "../comunidad";
import { useToggleSavedPlan } from "../guardados";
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

/** La ficha con el guardar de verdad, como la monta su ruta. */
function Screen({ planId: id }: { planId: string }) {
  const { mutateAsync } = useToggleSavedPlan(id);
  return <PlanScreen planId={id} onSetSaved={mutateAsync} />;
}

describe("PlanScreen", () => {
  // Como la API: la ficha dice `saved` según lo último guardado (guardar la vuelve a bajar).
  const savedRoutes = (initial: boolean, status = 200) => {
    let saved = initial;
    const set = (value: boolean, ok: number) => () => {
      if (status !== 200) return reply(status, {});
      saved = value;
      return reply(ok, ok === 204 ? undefined : {});
    };
    return installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture({ saved })),
      [`PUT /v1/guardados/planes/${planId(1)}`]: set(true, 200),
      [`DELETE /v1/guardados/planes/${planId(1)}`]: set(false, 204),
      "GET /v1/guardados/planes": () => reply(200, { plans: [] }),
    });
  };
  const marker = () => screen.getByRole("button", { name: /^(Guardar|Guardado)$/ });

  it("un plan guardado pinta el marcador marcado y tocarlo lo quita sin navegar", async () => {
    const calls = savedRoutes(true);
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    expect(marker().props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(marker());
    await waitFor(() => {
      expect(marker().props.accessibilityState).toMatchObject({ selected: false });
    });
    expect(calls.some((c) => c.key.startsWith("DELETE /v1/guardados/planes/"))).toBe(true);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("guardar no cambia de pantalla y avisa con «Añadir a lista»", async () => {
    savedRoutes(false);
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Guardar plan" }));
    expect(await screen.findByText("Plan guardado")).toBeTruthy();
    await waitFor(() => {
      expect(marker().props.accessibilityState).toMatchObject({ selected: true });
    });
    expect(screen.getByRole("button", { name: "Quitar de guardados" })).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Añadir a lista" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/guardados?pestana=listas");
  });

  it("si guardar falla, lo dice y el marcador no cambia", async () => {
    savedRoutes(false, 500);
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    await fireEvent.press(marker());
    expect(await screen.findByText("No hemos podido guardarlo. Inténtalo de nuevo.")).toBeTruthy();
    expect(marker().props.accessibilityState).toMatchObject({ selected: false });
  });

  it("sin red, guardar dice que necesita conexión", async () => {
    installFakeApi({ [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture()) });
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    await setNetwork({ online: false });
    await fireEvent.press(marker());
    expect(await screen.findByText("Necesita conexión")).toBeTruthy();
    expect(screen.queryByText(/No hemos podido/)).toBeNull();
  });

  it("sin red, dejar de guardar dice que necesita conexión y el marcador sigue marcado", async () => {
    // Sin red, la petición no llega: `fetch` falla.
    installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture({ saved: true })),
      [`DELETE /v1/guardados/planes/${planId(1)}`]: () => {
        throw new TypeError("Network request failed");
      },
    });
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    await setNetwork({ online: false });
    await fireEvent.press(marker());
    expect(await screen.findByText("Necesita conexión")).toBeTruthy();
    expect(screen.queryByText(/No hemos podido/)).toBeNull();
    expect(marker().props.accessibilityState).toMatchObject({ selected: true });
  });

  it("un tramo con nota la pinta", async () => {
    const plan = planDetailFixture();
    const first = plan.itinerary[0]?.stops[0];
    if (first) first.travelToNext = { mode: "metro", minutes: 8, note: "Línea azul hasta Santa" };
    serve(plan);
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Línea azul hasta Santa")).toBeTruthy();
  });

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
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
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
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Quitar de destacados" }));
    expect(await screen.findByText("Este plan ya no está publicado.")).toBeTruthy();
    expect(screen.queryByText("Este plan ya no está en revisión.")).toBeNull();
  });

  it("a quien no revisa no le ofrece destacar", async () => {
    const calls = serve();
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    await waitFor(() => {
      expect(calls.some((call) => call.key === "GET /v1/revision/planes")).toBe(true);
    });
    expect(screen.queryByRole("button", { name: "Destacar" })).toBeNull();
  });

  it("paints the title, author, days, stops, price level and pace, and the texts of the plan", async () => {
    serve();
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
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

  it("sin consejos no pinta la sección «Consejos»", async () => {
    serve(planDetailFixture({ tips: [] }));
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    expect(screen.queryByText("Consejos")).toBeNull();
    expect(screen.getByText("Itinerario")).toBeTruthy();
  });

  it("hides the budget when the plan has none", async () => {
    serve(planDetailFixture({ budgetPerDayEur: null }));
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    expect(screen.queryByText("Presupuesto")).toBeNull();
  });

  it("lists «Qué incluye» with what is true: the photos only when the plan has them", async () => {
    serve();
    const { unmount } = await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Qué incluye")).toBeTruthy();
    expect(screen.getByText("Itinerario completo con horarios y mapa")).toBeTruthy();
    expect(screen.getByText("Fotos y vídeos de quien lo hizo")).toBeTruthy();
    // Lo que el boceto da de otra fase no se pinta.
    expect(screen.queryByText(/Enlaces de reserva/)).toBeNull();
    expect(screen.queryByText(/Ajuste a tus fechas/)).toBeNull();
    expect(screen.queryByText(/pago/)).toBeNull();
    await unmount();
    serve(planDetailFixture({ media: [], cover: null }));
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Qué incluye");
    expect(screen.queryByText("Fotos y vídeos de quien lo hizo")).toBeNull();
  });

  it("paints the itinerary with its excursion and the «Rincón» label, and no prices of other phases", async () => {
    serve();
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Día 1 · Alfama y Belém")).toBeTruthy();
    expect(screen.getByText("09:00")).toBeTruthy();
    expect(screen.getByText("Café en Baixa")).toBeTruthy();
    expect(screen.getByText("Miradouro da Graça")).toBeTruthy();
    expect(screen.getByText("Rincón")).toBeTruthy();
    // La etiqueta del plan y la parada gratis.
    expect(screen.getAllByText("Gratis")).toHaveLength(2);
    expect(screen.getByText("Excursión a Sintra")).toBeTruthy();
    expect(screen.getByText("40 min en tren por trayecto")).toBeTruthy();
    expect(screen.getByText("Palacios entre la niebla, a 40 minutos de Lisboa.")).toBeTruthy();
    for (const other of [/Comprar/, /Reservar/, /reseñas/, /Plan probado/, /Encaja/]) {
      expect(screen.queryByText(other)).toBeNull();
    }
  });

  it("a stop row opens its card", async () => {
    serve();
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Abrir Café en Baixa" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/parada/${stopId(1)}`);
  });

  it("without photos the cover shows the city", async () => {
    serve(planDetailFixture({ media: [], cover: null }));
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Lisboa")).toBeTruthy();
    expect(screen.queryByText("Fotos y vídeos")).toBeNull();
    expect(screen.queryByText("Ver con fotos")).toBeNull();
  });

  it("shows the photo strip with «+N», and opens the gallery, a photo and the view with photos", async () => {
    serve();
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Fotos y vídeos")).toBeTruthy();
    expect(screen.getByText("+3")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ver todo" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/galeria`);
    await fireEvent.press(screen.getAllByLabelText("Foto")[0] as never);
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/foto/${mediaId(1)}`);
    await fireEvent.press(screen.getByRole("button", { name: "Ver con fotos" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}/con-fotos`);
  });

  it("sin cuenta: el aviso, y guardar y usar piden cuenta", async () => {
    serve();
    await renderApp(<Screen planId={planId(1)} />);
    expect(
      await screen.findByText("Estás explorando sin cuenta. Puedes leer los planes gratis."),
    ).toBeTruthy();
    for (const name of ["Guardar", "Guardar plan"]) {
      await fireEvent.press(screen.getByRole("button", { name }));
      expect(mockRouter.push).toHaveBeenLastCalledWith(
        `/necesitas-cuenta?planId=${planId(1)}&accion=guardar`,
      );
    }
    await fireEvent.press(screen.getByRole("button", { name: "Usar este plan" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(
      `/necesitas-cuenta?planId=${planId(1)}&accion=usar`,
    );
  });

  it("con cuenta, «Usar este plan» lleva a usarlo", async () => {
    serve();
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Usar este plan" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/planes/${planId(1)}/usar`);
    expect(screen.queryByText(/explorando sin cuenta/)).toBeNull();
  });

  it("a plan its author hid says so", async () => {
    serve(planDetailFixture({ hiddenByAuthor: true }));
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    expect(
      await screen.findByText(
        "Su autor ha retirado este plan. Sigues viéndolo porque lo guardaste o lo hiciste tú.",
      ),
    ).toBeTruthy();
  });

  it("a starter plan shows its author without «Creador»", async () => {
    serve(
      planDetailFixture({
        author: { kind: "app", name: "TravelTrovel", profileLink: null },
        uses: 0,
        media: [],
      }),
    );
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("TravelTrovel")).toBeTruthy();
    expect(screen.getByText("Plan de partida")).toBeTruthy();
    // Los planes de la app no llevan a ningún perfil.
    expect(screen.queryByRole("button", { name: /Ver el perfil de/ })).toBeNull();
  });

  it.each([
    ["with @user, to /perfil/<user>", "rui.viaja", "/perfil/rui.viaja"],
    ["without it, to /creadores/<id>", null, "/creadores/a3000000-0000-4000-8000-000000000009"],
  ])("the author opens their page: %s", async (_case, username, href) => {
    serve(
      planDetailFixture({
        author: {
          kind: "profile",
          name: "Rui P.",
          profileLink: { username, profileId: "a3000000-0000-4000-8000-000000000009" },
        },
      }),
    );
    await renderApp(<Screen planId={planId(1)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ver el perfil de Rui P." }));
    expect(mockRouter.push).toHaveBeenCalledWith(href);
  });

  it("says it needs a connection when offline and not loaded", async () => {
    serve();
    await setNetwork({ online: false });
    onlineManager.setOnline(false);
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("El plan necesita conexión")).toBeTruthy();
    expect(screen.getByText("Conéctate para ver el plan.")).toBeTruthy();
  });

  it("con la insignia, «Plan probado» va junto al autor y abre su explicación", async () => {
    serve(planDetailFixture({ verified: true }));
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Rui P.");
    await fireEvent.press(screen.getByRole("button", { name: "Plan probado. Qué significa" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/plan-probado");
  });

  it("a plan that does not exist says so and goes back to Descubrir", async () => {
    installFakeApi({});
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    expect(await screen.findByText("Este plan no está disponible")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ver planes" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/descubrir");
  });
});

describe("PlanScreen · reseñas", () => {
  const review = (n: number, name: string, stars: number) => ({
    id: `f7100000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    planId: planId(1),
    author: { name, profileLink: null },
    stars,
    tags: [],
    text: `Reseña de ${name}.`,
    media: [],
    tripMonth: "2026-10",
    edited: false,
    mine: false,
    createdAt: `2026-10-2${String(n)}T10:00:00.000Z`,
  });
  const trip = {
    tripId: "0190a000-0000-7000-8000-000000000001",
    startDate: "2026-10-14",
    endDate: "2026-10-17",
  };
  const serveReviews = (permission: Record<string, unknown>) =>
    installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture()),
      [`GET /v1/planes/${planId(1)}/resenas`]: () =>
        reply(200, {
          summary: {
            average: 14 / 3,
            count: 3,
            histogram: { "1": 0, "2": 0, "3": 0, "4": 1, "5": 2 },
          },
          permission: { allowed: false, reason: null, trip: null, myReviewId: null, ...permission },
          reviews: [review(3, "Lucía P.", 5), review(2, "David R.", 4), review(1, "Carmen S.", 5)],
          nextCursor: null,
        }),
    });
  /** La ficha como la monta su ruta, con la nota y las reseñas de `comunidad`. */
  function WithReviews() {
    const { mutateAsync } = useToggleSavedPlan(planId(1));
    return (
      <PlanScreen
        planId={planId(1)}
        onSetSaved={mutateAsync}
        rating={<PlanRating planId={planId(1)} />}
        reviews={<PlanReviews planId={planId(1)} />}
      />
    );
  }

  it("under the title, the rating opens the reviews; below, the 2 most recent and «Escribir reseña»", async () => {
    serveReviews({ allowed: true, trip });
    await renderApp(<WithReviews />, { signedIn: true });
    await fireEvent.press(
      await screen.findByRole("button", {
        name: "Nota media: 4,7 de 5, 3 reseñas. Ver las reseñas",
      }),
    );
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/planes/${planId(1)}/resenas`);
    expect(screen.getByText("4,7 · 3 reseñas")).toBeTruthy();
    expect(screen.getByText("Lucía P.")).toBeTruthy();
    expect(screen.getByText("David R.")).toBeTruthy();
    expect(screen.queryByText("Carmen S.")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Ver las 3 reseñas" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/planes/${planId(1)}/resenas`);
    await fireEvent.press(screen.getByRole("button", { name: "Escribir reseña" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/planes/${planId(1)}/valorar`);
    expect(screen.queryByText("Solo pueden reseñar quienes viajaron con este plan")).toBeNull();
  });

  it("with a trip that has not started, says who can review and has no button", async () => {
    serveReviews({ reason: "not_started" });
    await renderApp(<WithReviews />, { signedIn: true });
    expect(
      await screen.findByText("Solo pueden reseñar quienes viajaron con este plan"),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Escribir reseña" })).toBeNull();
  });

  it("with my review, the button edits it", async () => {
    serveReviews({ reason: "already", myReviewId: "f7100000-0000-4000-8000-000000000009" });
    await renderApp(<WithReviews />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Editar tu reseña" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(
      `/planes/${planId(1)}/valorar?resena=f7100000-0000-4000-8000-000000000009`,
    );
  });
});

describe("PlanScreen · denunciar", () => {
  const RUI = "a3000000-0000-4000-8000-000000000077";
  const byRui = planDetailFixture({
    author: { kind: "profile", name: "Rui P.", profileLink: { username: null, profileId: RUI } },
  });
  const servePlan = (profileId: string | null) =>
    installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, byRui),
      ...(profileId === null
        ? {}
        : {
            "GET /v1/perfil/yo": () =>
              reply(200, {
                id: profileId,
                name: "Rui P.",
                username: "rui",
                city: null,
                bio: null,
              }),
          }),
    });

  it("«Denunciar este plan» opens Denunciar with the plan", async () => {
    servePlan(null);
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Denunciar este plan" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/planes/${planId(1)}/denunciar?target=plan&id=${planId(1)}`,
    );
  });

  it("without a session it leads to «Crea tu cuenta»", async () => {
    servePlan(null);
    await renderApp(<Screen planId={planId(1)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Denunciar este plan" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/necesitas-cuenta?planId=${planId(1)}&accion=denunciar`,
    );
  });

  it("while my profile loads it does not offer to report: it could be mine", async () => {
    let release: (response: Response) => void = () => undefined;
    installFakeApi({
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, byRui),
      "GET /v1/perfil/yo": () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    });
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    expect(screen.queryByRole("button", { name: "Denunciar este plan" })).toBeNull();
    release(reply(200, { id: RUI, name: "Rui P.", username: "rui", city: null, bio: null }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Denunciar este plan" })).toBeNull();
    });
  });

  it("my own plan is not offered for reporting", async () => {
    servePlan(RUI);
    await renderApp(<Screen planId={planId(1)} />, { signedIn: true });
    await screen.findByText("Lisboa a pie, 1 día");
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Denunciar este plan" })).toBeNull();
    });
  });
});
