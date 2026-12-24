import { fixturePlans, summarizePlan } from "./planes";
import type { Trip } from "./types";

// Guardados de la maqueta: los planes, lugares y listas de ejemplo de los bocetos Guardados,
// GuardadosLugares y GuardadosListas, en memoria. Con 4 planes guardados, 3 lugares y 2 listas. No
// mira roles: la lista de grupo la crea quien la pide (la API deja borrarla solo a su creador).

type Handler = (context: {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
}) => Response;

export type GuardadosDeps = {
  route: (key: string, handler: Handler) => void;
  reply: (status: number, body?: unknown) => Response;
  fail: (status: number, code: string) => Response;
  newId: () => string;
  trips: () => Trip[];
};

type Place = {
  id: string;
  name: string;
  kind: string;
  neighborhood: string;
  lat: number;
  lng: number;
  planId: string;
  planTitle: string;
};
type ListRecord = {
  id: string;
  name: string;
  visibility: "private" | "trip";
  tripId: string | null;
  items: { id: string; planId: string | null; placeId: string | null }[];
};

const placeUuid = (n: number) => `f6d00000-0001-4000-8000-${String(n).padStart(12, "0")}`;
const listUuid = (n: number) => `f6e00000-0001-4000-8000-${String(n).padStart(12, "0")}`;
const itemUuid = (n: number) => `f6f00000-0001-4000-8000-${String(n).padStart(12, "0")}`;

export function registerGuardados({ route, reply, fail, newId, trips }: GuardadosDeps) {
  const plans = fixturePlans();
  const planById = (id: string | undefined) => plans.find((plan) => plan.id === id);
  const stopsOf = (plan: (typeof plans)[number]) => plan.itinerary.flatMap((day) => day.stops);

  const savedPlanIds = new Set(plans.slice(0, 4).map((plan) => plan.id));
  const places = new Map<string, Place>();
  const placeFrom = (plan: (typeof plans)[number], stopIndex: number, id: string): Place => {
    const stop = stopsOf(plan)[stopIndex];
    return {
      id,
      name: stop?.name ?? plan.title,
      kind: stop?.kind ?? "",
      neighborhood: stop?.neighborhood ?? "",
      lat: stop?.lat ?? 0,
      lng: stop?.lng ?? 0,
      planId: plan.id,
      planTitle: plan.title,
    };
  };
  const [lisboa, kioto] = plans;
  if (lisboa !== undefined && kioto !== undefined) {
    for (const [n, plan, index] of [
      [1, kioto, 2],
      [2, lisboa, 1],
      [3, lisboa, 3],
    ] as const) {
      places.set(placeUuid(n), placeFrom(plan, index, placeUuid(n)));
    }
  }
  const lists = new Map<string, ListRecord>([
    [
      listUuid(1),
      {
        id: listUuid(1),
        name: "Para Lisboa",
        visibility: "private",
        tripId: null,
        items: [
          { id: itemUuid(1), planId: lisboa?.id ?? null, placeId: null },
          { id: itemUuid(2), planId: null, placeId: placeUuid(2) },
          { id: itemUuid(3), planId: null, placeId: placeUuid(3) },
        ],
      },
    ],
    [
      listUuid(2),
      {
        id: listUuid(2),
        name: "Comer en Kioto",
        visibility: "private",
        tripId: null,
        items: [{ id: itemUuid(4), planId: null, placeId: placeUuid(1) }],
      },
    ],
  ]);

  const summaryOf = (list: ListRecord) => ({
    id: list.id,
    name: list.name,
    visibility: list.visibility,
    tripId: list.tripId,
    mine: true,
    itemCount: list.items.length,
  });
  const itemOf = (item: ListRecord["items"][number]) => {
    const plan = planById(item.planId ?? undefined);
    return {
      id: item.id,
      plan: plan === undefined ? null : summarizePlan(plan),
      place: item.placeId === null ? null : (places.get(item.placeId) ?? null),
    };
  };
  const detailOf = (list: ListRecord) => ({ ...summaryOf(list), items: list.items.map(itemOf) });
  const listOr404 = (id: string | undefined, then: (list: ListRecord) => Response) => {
    const list = id === undefined ? undefined : lists.get(id);
    return list === undefined ? fail(404, "NOT_FOUND") : then(list);
  };

  route("GET /v1/guardados/planes", () =>
    reply(200, {
      plans: plans.filter((plan) => savedPlanIds.has(plan.id)).map(summarizePlan),
    }),
  );
  route("PUT /v1/guardados/planes/:planId", ({ params }) => {
    const plan = planById(params["planId"]);
    if (plan === undefined) return fail(404, "NOT_FOUND");
    savedPlanIds.add(plan.id);
    return reply(204);
  });
  route("DELETE /v1/guardados/planes/:planId", ({ params }) => {
    savedPlanIds.delete(params["planId"] ?? "");
    return reply(204);
  });

  route("GET /v1/guardados/lugares", () => reply(200, { places: [...places.values()] }));
  route("POST /v1/guardados/lugares", ({ body }) => {
    const plan = planById(typeof body["planId"] === "string" ? body["planId"] : undefined);
    const index = plan === undefined ? -1 : stopsOf(plan).findIndex((s) => s.id === body["stopId"]);
    if (plan === undefined || index < 0) return fail(404, "NOT_FOUND");
    const stop = stopsOf(plan)[index];
    const existing = [...places.values()].find(
      (place) => place.planId === plan.id && place.name === stop?.name,
    );
    if (existing !== undefined) return reply(201, existing);
    const place = placeFrom(plan, index, newId());
    places.set(place.id, place);
    return reply(201, place);
  });
  route("DELETE /v1/guardados/lugares/:placeId", ({ params }) => {
    const id = params["placeId"] ?? "";
    places.delete(id);
    for (const list of lists.values()) list.items = list.items.filter((i) => i.placeId !== id);
    return reply(204);
  });

  route("GET /v1/guardados/listas", () =>
    reply(200, { lists: [...lists.values()].map(summaryOf) }),
  );
  route("POST /v1/guardados/listas", ({ body }) => {
    const visibility = body["visibility"] === "trip" ? "trip" : "private";
    const tripId = typeof body["tripId"] === "string" ? body["tripId"] : null;
    if (visibility === "trip" && !trips().some((trip) => trip.id === tripId)) {
      return fail(404, "NOT_FOUND");
    }
    const list: ListRecord = {
      id: newId(),
      name: typeof body["name"] === "string" ? body["name"] : "",
      visibility,
      tripId: visibility === "trip" ? tripId : null,
      items: [],
    };
    lists.set(list.id, list);
    return reply(201, detailOf(list));
  });
  route("GET /v1/guardados/listas/:listId", ({ params }) =>
    listOr404(params["listId"], (list) => reply(200, detailOf(list))),
  );
  route("PUT /v1/guardados/listas/:listId", ({ params, body }) =>
    listOr404(params["listId"], (list) => {
      if (typeof body["name"] === "string") list.name = body["name"];
      return reply(200, detailOf(list));
    }),
  );
  route("DELETE /v1/guardados/listas/:listId", ({ params }) =>
    listOr404(params["listId"], (list) => {
      lists.delete(list.id);
      return reply(204);
    }),
  );
  route("POST /v1/guardados/listas/:listId/elementos", ({ params, body }) =>
    listOr404(params["listId"], (list) => {
      const planId = typeof body["planId"] === "string" ? body["planId"] : null;
      const placeId = typeof body["placeId"] === "string" ? body["placeId"] : null;
      const item = { id: newId(), planId, placeId };
      list.items.push(item);
      return reply(201, itemOf(item));
    }),
  );
  route("DELETE /v1/guardados/listas/:listId/elementos/:itemId", ({ params }) =>
    listOr404(params["listId"], (list) => {
      list.items = list.items.filter((item) => item.id !== params["itemId"]);
      return reply(204);
    }),
  );

  return { isSaved: (planId: string) => savedPlanIds.has(planId) };
}
