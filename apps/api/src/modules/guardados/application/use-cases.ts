import type {
  ListInput,
  PlanMediaRef,
  PlanSummary,
  PublicList,
  PublicListItem,
  PublicListSummary,
  SavedPlace as SavedPlaceView,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { ListItem, SavedList, SavedPlace } from "../domain/saved.js";
import type { ListOwners, PlanSource, TripMembers } from "./ports.js";
import type { SavedRepository } from "./saved-repository.js";

export type SavedUseCaseDeps = {
  repo: SavedRepository;
  members: TripMembers;
  plans: PlanSource;
  owners: ListOwners;
  newId(): string;
  now(): Date;
};

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const forbidden = () => new DomainError("FORBIDDEN", "Sin permiso", 403);
const profileNotPublic = () =>
  new DomainError(
    "PROFILE_NOT_PUBLIC",
    "Una lista pública necesita «Perfil público» encendido",
    409,
  );

const invalid = (message: string) => new DomainError("INVALID_REQUEST", message, 400);
const moderated = () =>
  new DomainError(
    "INVALID_REQUEST",
    "Esta lista se retiró por moderación: no puede ser pública",
    409,
  );

const placeView = (p: SavedPlace): SavedPlaceView => ({
  id: p.id,
  name: p.name,
  kind: p.kind,
  neighborhood: p.neighborhood,
  lat: p.lat,
  lng: p.lng,
  planId: p.planId,
  planTitle: p.planTitle,
});

/** Lo que `planes` pregunta: ¿tiene esa persona el plan guardado? (también si está oculto). */
export function isSaved(
  deps: Pick<SavedUseCaseDeps, "repo">,
  profileId: string,
  planId: string,
): Promise<boolean> {
  return deps.repo.isPlanSaved(profileId, planId);
}

// --- Planes -----------------------------------------------------------------------------

/** Idempotente. Un plan que la persona no puede ver (borrador, sin aprobar, inexistente): 404. */
export async function savePlan(
  deps: SavedUseCaseDeps,
  profileId: string,
  planId: string,
): Promise<void> {
  if (!(await deps.plans.get(profileId, planId))) throw notFound();
  await deps.repo.savePlan(profileId, planId, deps.now());
}

export async function unsavePlan(
  deps: Pick<SavedUseCaseDeps, "repo">,
  profileId: string,
  planId: string,
): Promise<void> {
  await deps.repo.unsavePlan(profileId, planId);
}

/** Los planes guardados que aún puede ver; el que dejó de verse no sale (pero sigue guardado). */
export async function listSavedPlans(
  deps: SavedUseCaseDeps,
  profileId: string,
): Promise<PlanSummary[]> {
  const out: PlanSummary[] = [];
  for (const planId of await deps.repo.listSavedPlanIds(profileId)) {
    const card = await deps.plans.get(profileId, planId);
    if (card) out.push(card.summary);
  }
  return out;
}

// --- Lugares ----------------------------------------------------------------------------

export async function savePlace(
  deps: SavedUseCaseDeps,
  profileId: string,
  input: { planId: string; stopId: string },
): Promise<SavedPlaceView> {
  const card = await deps.plans.get(profileId, input.planId);
  // Por su id en la versión publicada o por su linaje (una ficha guardada sin red puede ser de una
  // versión anterior). El lugar se guarda por el linaje: así una versión nueva no lo duplica.
  const stop =
    card?.stops.find((s) => s.id === input.stopId) ??
    card?.stops.find((s) => s.originStopId === input.stopId);
  if (!card || !stop) throw notFound();
  const existing =
    (await deps.repo.findPlace(profileId, input.planId, stop.originStopId)) ??
    (await deps.repo.findPlace(profileId, input.planId, stop.id));
  if (existing) return placeView(existing);
  const place: SavedPlace = {
    id: deps.newId(),
    profileId,
    planId: input.planId,
    stopId: stop.originStopId,
    planTitle: card.summary.title,
    name: stop.name,
    kind: stop.kind,
    neighborhood: stop.neighborhood,
    lat: stop.lat,
    lng: stop.lng,
    createdAt: deps.now(),
  };
  // Si otra petición la guardó a la vez, vale la que ya estaba.
  return placeView(await deps.repo.insertPlace(place));
}

export async function listSavedPlaces(
  deps: Pick<SavedUseCaseDeps, "repo">,
  profileId: string,
): Promise<SavedPlaceView[]> {
  return (await deps.repo.listPlaces(profileId)).map(placeView);
}

export async function deleteSavedPlace(
  deps: Pick<SavedUseCaseDeps, "repo">,
  profileId: string,
  placeId: string,
): Promise<void> {
  await deps.repo.deletePlace(profileId, placeId);
}

// --- Listas -----------------------------------------------------------------------------

/**
 * Toda decisión de acceso a una lista desde Guardados pasa por aquí. Una privada o una pública es
 * de quien la creó; una de grupo, de los miembros activos del viaje. Cualquier otra persona: 404 (la
 * pública la ve por su enlace, `getPublicList`, sin poder cambiarla).
 */
async function accessibleList(
  deps: Pick<SavedUseCaseDeps, "repo" | "members">,
  profileId: string,
  listId: string,
): Promise<SavedList> {
  const list = await deps.repo.findList(listId);
  if (!list) throw notFound();
  if (list.visibility !== "trip") {
    if (list.profileId !== profileId) throw notFound();
  } else if (list.tripId === null || !(await deps.members.isMember(list.tripId, profileId))) {
    throw notFound();
  }
  return list;
}

async function checkTarget(
  deps: Pick<SavedUseCaseDeps, "members" | "owners">,
  profileId: string,
  input: ListInput,
): Promise<void> {
  // Una lista pública necesita un perfil donde verse: la app enciende antes «Perfil público».
  if (input.visibility === "public" && !(await deps.owners.of(profileId))?.username) {
    throw profileNotPublic();
  }
  if (
    input.visibility === "trip" &&
    !(await deps.members.isMember(input.tripId as string, profileId))
  ) {
    throw notFound();
  }
}

type ListView = {
  id: string;
  name: string;
  visibility: "private" | "trip" | "public";
  tripId: string | null;
  /** `true` si quien pregunta la creó: solo esa persona cambia su visibilidad o la borra. */
  mine: boolean;
};

const summaryOf = (
  l: SavedList,
  itemCount: number,
  viewerId: string,
): ListView & { itemCount: number } => ({
  id: l.id,
  name: l.name,
  visibility: l.visibility,
  tripId: l.tripId,
  mine: l.profileId === viewerId,
  itemCount,
});

export type ListItemView = {
  id: string;
  plan: PlanSummary | null;
  place: SavedPlaceView | null;
};

/** Los elementos con sus datos; el plan que `viewer` ya no puede ver no sale (`null`: sin sesión). */
async function itemsOf(
  deps: Pick<SavedUseCaseDeps, "repo" | "plans">,
  profileId: string | null,
  items: ListItem[],
): Promise<ListItemView[]> {
  const places = new Map(
    (await deps.repo.getPlacesByIds(items.flatMap((i) => (i.placeId ? [i.placeId] : [])))).map(
      (p) => [p.id, p],
    ),
  );
  const out: ListItemView[] = [];
  for (const item of items) {
    if (item.planId) {
      const card = await deps.plans.get(profileId, item.planId);
      if (card) out.push({ id: item.id, plan: card.summary, place: null });
    } else if (item.placeId) {
      const place = places.get(item.placeId);
      if (place) out.push({ id: item.id, plan: null, place: placeView(place) });
    }
  }
  return out;
}

export type SavedListView = ListView & {
  itemCount: number;
  /** Retirada por la moderación (`moderatedAt`): ya no puede volver a ser pública. */
  moderated: boolean;
  items: ListItemView[];
};

async function fullView(
  deps: SavedUseCaseDeps,
  profileId: string,
  list: SavedList,
): Promise<SavedListView> {
  const items = await itemsOf(deps, profileId, await deps.repo.listItems(list.id));
  return {
    ...summaryOf(list, items.length, profileId),
    moderated: Boolean(list.moderatedAt),
    items,
  };
}

export async function createList(
  deps: SavedUseCaseDeps,
  profileId: string,
  input: ListInput,
): Promise<SavedListView> {
  await checkTarget(deps, profileId, input);
  const list: SavedList = {
    id: deps.newId(),
    profileId,
    name: input.name,
    visibility: input.visibility,
    tripId: input.tripId,
    createdAt: deps.now(),
  };
  await deps.repo.insertList(list);
  return { ...summaryOf(list, 0, profileId), moderated: false, items: [] };
}

export async function listLists(
  deps: Pick<SavedUseCaseDeps, "repo" | "members">,
  profileId: string,
): Promise<(ListView & { itemCount: number })[]> {
  const lists = await deps.repo.listListsFor(profileId, await deps.members.tripIdsOf(profileId));
  return lists.map((l) => summaryOf(l, l.itemCount, profileId));
}

export async function getList(
  deps: SavedUseCaseDeps,
  profileId: string,
  listId: string,
): Promise<SavedListView> {
  return fullView(deps, profileId, await accessibleList(deps, profileId, listId));
}

/** Cualquier miembro la renombra; solo quien la creó cambia su visibilidad o su viaje. */
export async function updateList(
  deps: SavedUseCaseDeps,
  profileId: string,
  listId: string,
  input: ListInput,
): Promise<SavedListView> {
  const list = await accessibleList(deps, profileId, listId);
  const sameTarget = list.visibility === input.visibility && list.tripId === input.tripId;
  if (!sameTarget) {
    if (list.profileId !== profileId) throw forbidden();
    if (input.visibility === "public") {
      // Solo una «Solo yo» pasa a pública: una de grupo es de todo el grupo, y una retirada por la
      // moderación no vuelve.
      if (list.visibility === "trip") throw invalid("Una lista de grupo no puede ser pública");
      if (list.moderatedAt) throw moderated();
    }
    await checkTarget(deps, profileId, input);
  }
  const updated: SavedList = {
    ...list,
    name: input.name,
    visibility: input.visibility,
    tripId: input.tripId,
  };
  // La moderación pudo retirarla entre la lectura y la escritura: el guardado no la deshace.
  if (!(await deps.repo.updateList(updated))) {
    if ((await deps.repo.findList(listId))?.moderatedAt) throw moderated();
    throw notFound();
  }
  return fullView(deps, profileId, updated);
}

/** Borrarla es de quien la creó: otro miembro de un grupo, 403. */
export async function deleteList(
  deps: SavedUseCaseDeps,
  profileId: string,
  listId: string,
): Promise<void> {
  const list = await accessibleList(deps, profileId, listId);
  if (list.profileId !== profileId) throw forbidden();
  await deps.repo.deleteList(list.id);
}

export async function addListItem(
  deps: SavedUseCaseDeps,
  profileId: string,
  listId: string,
  input: { planId: string } | { placeId: string },
): Promise<ListItemView> {
  const list = await accessibleList(deps, profileId, listId);
  const base = { id: deps.newId(), listId: list.id, createdAt: deps.now() };
  if ("planId" in input) {
    if (!(await deps.plans.get(profileId, input.planId))) throw notFound();
    const item = await deps.repo.addItem({ ...base, planId: input.planId, placeId: null });
    return (await itemsOf(deps, profileId, [item]))[0] as ListItemView;
  }
  // Solo un lugar que guardé yo.
  const [place] = await deps.repo.getPlacesByIds([input.placeId]);
  if (!place || place.profileId !== profileId) throw notFound();
  const item = await deps.repo.addItem({ ...base, planId: null, placeId: place.id });
  return (await itemsOf(deps, profileId, [item]))[0] as ListItemView;
}

export async function removeListItem(
  deps: SavedUseCaseDeps,
  profileId: string,
  listId: string,
  itemId: string,
): Promise<void> {
  const list = await accessibleList(deps, profileId, listId);
  if (!(await deps.repo.deleteItem(list.id, itemId))) throw notFound();
}

// --- Listas públicas ---------------------------------------------------------------------

/**
 * Lo que enseña una lista pública a cualquiera: sus planes como los ve alguien sin sesión (los no
 * publicados, ocultos o retirados no salen) y sus lugares, que ya son una copia pública. La portada
 * es la foto del primer plan con foto que sale.
 */
async function publicContentOf(
  deps: Pick<SavedUseCaseDeps, "repo" | "plans">,
  list: SavedList,
): Promise<{ cover: PlanMediaRef | null; items: PublicListItem[] }> {
  const items: PublicListItem[] = [];
  // Un lugar sigue aunque su plan ya no se vea, pero sin enlace a él (ni su título).
  const seen = new Map<string, boolean>();
  const planSeen = async (planId: string) => {
    if (!seen.has(planId)) seen.set(planId, (await deps.plans.get(null, planId)) !== null);
    return seen.get(planId) === true;
  };
  for (const view of await itemsOf(deps, null, await deps.repo.listItems(list.id))) {
    if (view.plan) items.push({ type: "plan", plan: view.plan });
    else if (view.place) {
      const place = (await planSeen(view.place.planId))
        ? view.place
        : { ...view.place, planId: null, planTitle: null };
      items.push({ type: "place", place });
    }
  }
  const withPhoto = items.find((i) => i.type === "plan" && i.plan.cover?.kind === "photo");
  const cover =
    withPhoto?.type === "plan" && withPhoto.plan.cover
      ? { planId: withPhoto.plan.id, ...withPhoto.plan.cover }
      : null;
  return { cover, items };
}

/**
 * Una lista pública por su enlace, sin sesión. 404 si no existe o no es pública, y también si su
 * dueña ya no tiene «Perfil público» o borró la cuenta (por si se perdiera el aviso que la pasa a
 * «Solo yo»).
 */
export async function getPublicList(
  deps: Pick<SavedUseCaseDeps, "repo" | "plans" | "owners">,
  listId: string,
): Promise<PublicList> {
  const list = await deps.repo.findList(listId);
  if (!list || list.visibility !== "public") throw notFound();
  const owner = await deps.owners.of(list.profileId);
  if (!owner?.username) throw notFound();
  const { cover, items } = await publicContentOf(deps, list);
  return {
    id: list.id,
    name: list.name,
    cover,
    owner: {
      name: owner.name,
      profileLink: { username: owner.username, profileId: list.profileId },
    },
    items,
  };
}

/** Las listas públicas de una persona, para su página de creador (puerto `PublicLists` de `perfil`). */
export async function publicListsOf(
  deps: Pick<SavedUseCaseDeps, "repo" | "plans">,
  profileId: string,
): Promise<PublicListSummary[]> {
  const out: PublicListSummary[] = [];
  for (const list of await deps.repo.listPublicListsBy(profileId)) {
    const { cover, items } = await publicContentOf(deps, list);
    out.push({ id: list.id, name: list.name, cover, itemCount: items.length });
  }
  return out;
}

/**
 * La moderación retira una lista (`ModerationTargets.hideList`): pasa a «Solo yo» y queda marcada,
 * así que su dueña ya no puede volver a hacerla pública. `null` si no existe.
 */
export async function hideList(
  deps: Pick<SavedUseCaseDeps, "repo" | "now">,
  listId: string,
): Promise<{ ownerProfileId: string; name: string } | null> {
  const list = await deps.repo.moderateList(listId, deps.now());
  return list ? { ownerProfileId: list.profileId, name: list.name } : null;
}

/** Lo que la bandeja de moderación necesita de una lista: dueña, nombre y si es pública. */
export async function listFacts(
  deps: Pick<SavedUseCaseDeps, "repo">,
  listId: string,
): Promise<{ ownerProfileId: string; name: string; visible: boolean } | null> {
  const list = await deps.repo.findList(listId);
  if (!list) return null;
  return { ownerProfileId: list.profileId, name: list.name, visible: list.visibility === "public" };
}

/** Al apagar «Perfil público» (`perfil.PublicProfileTurnedOff`), sus listas públicas pasan a «Solo yo». */
export async function makeListsPrivate(
  deps: Pick<SavedUseCaseDeps, "repo">,
  profileId: string,
): Promise<void> {
  await deps.repo.makePublicListsPrivate(profileId);
}

// --- Cuenta y viaje ---------------------------------------------------------------------

/** Lo que `guardados` entrega en «Descargar mis datos»: ids y datos que la persona guardó. */
export async function exportSaved(
  deps: Pick<SavedUseCaseDeps, "repo" | "members">,
  profileId: string,
): Promise<unknown> {
  // Las que creé (también las de un viaje que dejé) y las de grupo que veo.
  const mine = await deps.repo.listListsCreatedBy(profileId);
  const seen = await deps.repo.listListsFor(profileId, await deps.members.tripIdsOf(profileId));
  const lists = [...mine, ...seen.filter((l) => !mine.some((m) => m.id === l.id))];
  const withItems = [];
  for (const l of lists) {
    const items = await deps.repo.listItems(l.id);
    withItems.push({
      name: l.name,
      visibility: l.visibility,
      items: items.map((i) => ({ planId: i.planId, placeId: i.placeId })),
    });
  }
  return {
    plans: await deps.repo.listSavedPlanIds(profileId),
    places: (await deps.repo.listPlaces(profileId)).map(placeView),
    lists: withItems,
  };
}
