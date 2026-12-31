import { USER_ID } from "./fixtures";
import {
  fixturePlans,
  LUCIA_AUTHOR,
  LUCIA_ID,
  MARTA_AUTHOR,
  type PlanCommunity,
  summarizePlan,
} from "./planes";
import type { Trip } from "./types";

// Guardados de la maqueta: los planes, lugares y listas de ejemplo de los bocetos Guardados,
// GuardadosLugares y GuardadosListas, en memoria. Con 4 planes guardados, 3 lugares y 2 listas. No
// mira roles: la lista de grupo la crea quien la pide (la API deja borrarla solo a su creador).
// Desde la 6b, las listas públicas: las mías (con «Perfil público» encendido) y una de Lucía, que se
// abren por su enlace sin sesión.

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
  /** La nota, la insignia y si el plan se ve públicamente. */
  community?: PlanCommunity;
  /** Si tengo «Perfil público» encendido (una lista pública lo necesita) y mi `@usuario`. */
  me: () => { publicProfile: boolean; username: string };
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
  ownerId: string;
  name: string;
  visibility: "private" | "trip" | "public";
  tripId: string | null;
  /** La retiró la moderación: ya no vuelve a ser pública. */
  moderated: boolean;
  items: { id: string; planId: string | null; placeId: string | null }[];
};

const placeUuid = (n: number) => `f6d00000-0001-4000-8000-${String(n).padStart(12, "0")}`;
const listUuid = (n: number) => `f6e00000-0001-4000-8000-${String(n).padStart(12, "0")}`;
const itemUuid = (n: number) => `f6f00000-0001-4000-8000-${String(n).padStart(12, "0")}`;

/** La lista pública de Lucía: el plan de Roma y un lugar suyo. */
export const LUCIA_LIST_ID = "f6e00000-0005-4000-8000-000000000001";
const LUCIA_PLACE_ID = placeUuid(101);

export function registerGuardados({
  route,
  reply,
  fail,
  newId,
  trips,
  community,
  me,
}: GuardadosDeps) {
  const plans = fixturePlans();
  const planById = (id: string | undefined) => plans.find((plan) => plan.id === id);
  const stopsOf = (plan: (typeof plans)[number]) => plan.itinerary.flatMap((day) => day.stops);
  const summary = (plan: (typeof plans)[number]) =>
    summarizePlan(community?.decorate(plan) ?? plan);
  /** Si el plan se ve públicamente (para las listas públicas). */
  const isPublic = (plan: (typeof plans)[number]) => community?.listed(plan) ?? true;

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
  const [lisboa, kioto, roma] = plans;
  if (lisboa !== undefined && kioto !== undefined) {
    for (const [n, plan, index] of [
      [1, kioto, 2],
      [2, lisboa, 1],
      [3, lisboa, 3],
    ] as const) {
      places.set(placeUuid(n), placeFrom(plan, index, placeUuid(n)));
    }
  }
  // Los lugares de otras personas: solo salen en sus listas públicas.
  const foreignPlaces = new Map<string, Place>(
    roma === undefined ? [] : [[LUCIA_PLACE_ID, placeFrom(roma, 1, LUCIA_PLACE_ID)]],
  );
  const mine = (list: { id: string; name: string; items: ListRecord["items"] }): ListRecord => ({
    ...list,
    ownerId: USER_ID,
    visibility: "private",
    tripId: null,
    moderated: false,
  });
  const lists = new Map<string, ListRecord>([
    [
      listUuid(1),
      mine({
        id: listUuid(1),
        name: "Para Lisboa",
        items: [
          { id: itemUuid(1), planId: lisboa?.id ?? null, placeId: null },
          { id: itemUuid(2), planId: null, placeId: placeUuid(2) },
          { id: itemUuid(3), planId: null, placeId: placeUuid(3) },
        ],
      }),
    ],
    [
      listUuid(2),
      mine({
        id: listUuid(2),
        name: "Comer en Kioto",
        items: [{ id: itemUuid(4), planId: null, placeId: placeUuid(1) }],
      }),
    ],
    [
      LUCIA_LIST_ID,
      {
        id: LUCIA_LIST_ID,
        ownerId: LUCIA_ID,
        name: "Roma en tres cafés",
        visibility: "public",
        tripId: null,
        moderated: false,
        items: [
          { id: itemUuid(101), planId: roma?.id ?? null, placeId: null },
          { id: itemUuid(102), planId: null, placeId: LUCIA_PLACE_ID },
        ],
      },
    ],
  ]);
  const myLists = () => [...lists.values()].filter((list) => list.ownerId === USER_ID);

  const summaryOf = (list: ListRecord) => ({
    id: list.id,
    name: list.name,
    visibility: list.visibility,
    tripId: list.tripId,
    mine: true,
    itemCount: list.items.length,
  });
  const placeOf = (id: string | null) =>
    id === null ? null : (places.get(id) ?? foreignPlaces.get(id) ?? null);
  const itemOf = (item: ListRecord["items"][number]) => {
    const plan = planById(item.planId ?? undefined);
    return {
      id: item.id,
      plan: plan === undefined ? null : summary(plan),
      place: placeOf(item.placeId),
    };
  };
  const detailOf = (list: ListRecord) => ({
    ...summaryOf(list),
    moderated: list.moderated,
    items: list.items.map(itemOf),
  });
  const listOr404 = (id: string | undefined, then: (list: ListRecord) => Response) => {
    const list = id === undefined ? undefined : lists.get(id);
    return list === undefined || list.ownerId !== USER_ID ? fail(404, "NOT_FOUND") : then(list);
  };

  // --- Listas públicas ---------------------------------------------------------------------------
  const ownerPublic = (ownerId: string) => ownerId === LUCIA_ID || me().publicProfile;
  const isShown = (list: ListRecord) =>
    list.visibility === "public" && !list.moderated && ownerPublic(list.ownerId);
  /** Los elementos que se ven: los planes publicados y visibles, y los lugares (sin su plan si ya no). */
  type PublicItem =
    | { type: "plan"; plan: ReturnType<typeof summary> }
    | {
        type: "place";
        place: Omit<Place, "planId" | "planTitle"> & {
          planId: string | null;
          planTitle: string | null;
        };
      };
  const publicItems = (list: ListRecord) =>
    list.items.flatMap((item): PublicItem[] => {
      const plan = planById(item.planId ?? undefined);
      if (plan !== undefined) return isPublic(plan) ? [{ type: "plan", plan: summary(plan) }] : [];
      const place = placeOf(item.placeId);
      if (place === null) return [];
      const from = planById(place.planId);
      const visible = from !== undefined && isPublic(from);
      return [
        {
          type: "place",
          place: {
            ...place,
            planId: visible ? place.planId : null,
            planTitle: visible ? place.planTitle : null,
          },
        },
      ];
    });
  /** La portada: la foto del primer plan cuya portada es una foto. */
  const coverOf = (list: ListRecord) => {
    for (const item of publicItems(list)) {
      // Como la API: solo una foto (un vídeo no sirve de portada).
      if (item.type === "plan" && item.plan.cover?.kind === "photo") {
        return { ...item.plan.cover, planId: item.plan.id };
      }
    }
    return null;
  };
  const ownerOf = (ownerId: string) =>
    ownerId === LUCIA_ID
      ? { name: LUCIA_AUTHOR.name, profileLink: LUCIA_AUTHOR.profileLink }
      : {
          name: MARTA_AUTHOR.name,
          profileLink: { username: me().username, profileId: USER_ID },
        };

  route("GET /v1/listas/:listId", ({ params }) => {
    const list = lists.get(params["listId"] ?? "");
    if (list === undefined || !isShown(list)) return fail(404, "NOT_FOUND");
    return reply(200, {
      id: list.id,
      name: list.name,
      cover: coverOf(list),
      owner: ownerOf(list.ownerId),
      items: publicItems(list),
    });
  });

  route("GET /v1/guardados/planes", () =>
    reply(200, {
      plans: plans.filter((plan) => savedPlanIds.has(plan.id)).map(summary),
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
    for (const list of myLists()) list.items = list.items.filter((i) => i.placeId !== id);
    return reply(204);
  });

  route("GET /v1/guardados/listas", () => reply(200, { lists: myLists().map(summaryOf) }));
  route("POST /v1/guardados/listas", ({ body }) => {
    const visibility =
      body["visibility"] === "trip" || body["visibility"] === "public"
        ? body["visibility"]
        : "private";
    const tripId = typeof body["tripId"] === "string" ? body["tripId"] : null;
    if (visibility === "trip" && !trips().some((trip) => trip.id === tripId)) {
      return fail(404, "NOT_FOUND");
    }
    if (visibility === "public" && !me().publicProfile) return fail(409, "PROFILE_NOT_PUBLIC");
    const list: ListRecord = {
      id: newId(),
      ownerId: USER_ID,
      name: typeof body["name"] === "string" ? body["name"] : "",
      visibility,
      tripId: visibility === "trip" ? tripId : null,
      moderated: false,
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
      const visibility = body["visibility"];
      if (visibility === "public" && list.visibility !== "public") {
        // Una de grupo no pasa a pública; una retirada por la moderación, tampoco.
        if (list.visibility === "trip") return fail(400, "INVALID_REQUEST");
        if (list.moderated) return fail(409, "INVALID_REQUEST");
        if (!me().publicProfile) return fail(409, "PROFILE_NOT_PUBLIC");
        list.visibility = "public";
      } else if (visibility === "private" && list.visibility === "public") {
        list.visibility = "private";
      }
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

  return {
    isSaved: (planId: string) => savedPlanIds.has(planId),
    /** Las listas públicas que se ven de una persona, para su página de creador. */
    publicListsOf: (ownerId: string) =>
      [...lists.values()]
        .filter((list) => list.ownerId === ownerId && isShown(list))
        .map((list) => ({
          id: list.id,
          name: list.name,
          cover: coverOf(list),
          itemCount: publicItems(list).length,
        })),
    /** El nombre de una lista pública que se ve (para denunciarla), o `null`. */
    publicListName: (listId: string) => {
      const list = lists.get(listId);
      return list !== undefined && isShown(list) ? list.name : null;
    },
    /** La moderación la retira: deja de verse y no vuelve a ser pública. */
    hideList: (listId: string) => {
      const list = lists.get(listId);
      if (list === undefined) return;
      list.moderated = true;
      list.visibility = "private";
    },
    /** Al apagar «Perfil público», mis listas públicas pasan a «Solo yo». */
    makeMyPublicListsPrivate: () => {
      for (const list of myLists()) if (list.visibility === "public") list.visibility = "private";
    },
  };
}
