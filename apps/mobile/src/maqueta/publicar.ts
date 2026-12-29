import { TRIP_IDS } from "./fixtures";
import { fixturePlans } from "./planes";
import type { Trip } from "./types";

// «Mis planes» de la maqueta: un borrador sembrado desde el viaje de Kioto (con el itinerario del
// plan de partida de Kioto), en memoria. Sirve para el asistente de publicar; no mira roles ni
// comprueba lo que falta al enviar.

type Handler = (context: {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
}) => Response;

export type PublicarDeps = {
  route: (key: string, handler: Handler) => void;
  reply: (status: number, body?: unknown) => Response;
  fail: (status: number, code: string) => Response;
  newId: () => string;
  trips: () => Trip[];
};

export const MAQUETA_DRAFT_ID = "f6e00000-0000-4000-8000-000000000001";

type Plan = ReturnType<typeof fixturePlans>[number];
type Itinerary = Plan["itinerary"];

const draftItinerary = (itinerary: Itinerary, newId: () => string) =>
  itinerary.map((day) => ({
    day: day.day,
    title: `Día ${String(day.day)}`,
    excursion: null,
    stops: day.stops.map((stop, index) => ({
      ...stop,
      id: newId(),
      // Cada tercera parada sin consejo, para ver «Falta tu consejo».
      tip: index % 3 === 2 ? null : stop.tip,
      sources: [] as string[],
    })),
  }));

type Draft = {
  planId: string;
  version: number;
  step: number;
  details: Record<string, unknown>;
  itinerary: ReturnType<typeof draftItinerary>;
  selection: unknown[];
  peopleConfirmed: boolean;
};
type Record_ = { draft: Draft; tripId: string; status: "draft" | "in_review" };

export function registerPublicar({ route, reply, fail, newId, trips }: PublicarDeps) {
  const base = fixturePlans()[1] as Plan;
  const makeDraft = (planId: string, step: number, title: string): Draft => ({
    planId,
    version: 1,
    step,
    details: {
      title,
      summary: base.summary,
      categories: base.categories,
      forWhom: base.forWhom,
      pace: base.pace,
      bestTime: base.bestTime,
      budgetPerDayEur: null,
      tips: base.tips.slice(0, 3),
    },
    itinerary: draftItinerary(base.itinerary, newId),
    selection: [],
    peopleConfirmed: false,
  });
  const records = new Map<string, Record_>([
    [
      MAQUETA_DRAFT_ID,
      {
        draft: makeDraft(MAQUETA_DRAFT_ID, 2, "Kioto en 4 días"),
        tripId: TRIP_IDS.kioto,
        status: "draft",
      },
    ],
  ]);

  const myPlan = ({ draft, tripId, status }: Record_) => ({
    id: draft.planId,
    title: String(draft.details["title"]),
    city: base.city,
    country: base.country,
    days: draft.itinerary.length,
    stops: draft.itinerary.reduce((sum, day) => sum + day.stops.length, 0),
    categories: draft.details["categories"],
    author: { kind: "profile", name: "Marta R." },
    uses: 0,
    cover: null,
    featured: false,
    status,
    draftStep: status === "draft" ? draft.step : null,
    rejection: null,
    publishedVersion: null,
    hasDraftVersion: false,
    sourceTripId: tripId,
  });

  const withPlan = (planId: string | undefined, then: (found: Record_) => Response) => {
    const found = records.get(planId ?? "");
    return found === undefined ? fail(404, "NOT_FOUND") : then(found);
  };

  route("GET /v1/mis-planes", () => reply(200, { plans: [...records.values()].map(myPlan) }));
  route("POST /v1/mis-planes", ({ body }) => {
    const tripId = String(body["tripId"]);
    const trip = trips().find((one) => one.id === tripId);
    if (trip === undefined) return fail(404, "NOT_FOUND");
    if ([...records.values()].some((one) => one.tripId === tripId)) {
      return fail(409, "PLAN_ALREADY_EXISTS");
    }
    const draft = makeDraft(newId(), 1, trip.name);
    records.set(draft.planId, { draft, tripId, status: "draft" });
    return reply(201, draft);
  });
  route("GET /v1/mis-planes/:planId/borrador", ({ params }) =>
    withPlan(params["planId"], ({ draft }) => reply(200, draft)),
  );
  route("PUT /v1/mis-planes/:planId/borrador", ({ params, body }) =>
    withPlan(params["planId"], (found) => {
      found.draft = { ...found.draft, ...(body as Partial<Draft>) };
      return reply(200, found.draft);
    }),
  );
  route("POST /v1/mis-planes/:planId/borrador/recargar", ({ params }) =>
    withPlan(params["planId"], ({ draft }) => reply(200, draft)),
  );
  route("GET /v1/mis-planes/:planId/borrador/presupuesto", ({ params }) =>
    withPlan(params["planId"], () => reply(200, { perPersonPerDayEur: 62 })),
  );
  route("POST /v1/mis-planes/:planId/enviar", ({ params }) =>
    withPlan(params["planId"], (found) => {
      found.status = "in_review";
      return reply(200, myPlan(found));
    }),
  );
}
