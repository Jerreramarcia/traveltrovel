import type { ListInput, PlanSummary, SavedPlace as SavedPlaceView } from "@app/contracts";
import { DomainError } from "@app/shared";
import type { ListItem, SavedList, SavedPlace } from "../domain/saved.js";
import type { PlanSource, TripMembers } from "./ports.js";
import type { SavedRepository } from "./saved-repository.js";

export type SavedUseCaseDeps = {
  repo: SavedRepository;
  members: TripMembers;
  plans: PlanSource;
  newId(): string;
  now(): Date;
};

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const forbidden = () => new DomainError("FORBIDDEN", "Sin permiso", 403);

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
 * Toda decisión de acceso a una lista pasa por aquí. Una privada es de quien la creó; una de
 * grupo, de los miembros activos del viaje. Cualquier otra persona: 404.
 */
async function accessibleList(
  deps: Pick<SavedUseCaseDeps, "repo" | "members">,
  profileId: string,
  listId: string,
): Promise<SavedList> {
  const list = await deps.repo.findList(listId);
  if (!list) throw notFound();
  if (list.visibility === "private") {
    if (list.profileId !== profileId) throw notFound();
  } else if (list.tripId === null || !(await deps.members.isMember(list.tripId, profileId))) {
    throw notFound();
  }
  return list;
}

async function checkTarget(
  deps: Pick<SavedUseCaseDeps, "members">,
  profileId: string,
  input: ListInput,
): Promise<void> {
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
  visibility: "private" | "trip";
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

/** Los elementos con sus datos; el plan que `viewer` ya no puede ver no sale. */
async function itemsOf(
  deps: SavedUseCaseDeps,
  profileId: string,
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

export type SavedListView = ListView & { itemCount: number; items: ListItemView[] };

async function fullView(
  deps: SavedUseCaseDeps,
  profileId: string,
  list: SavedList,
): Promise<SavedListView> {
  const items = await itemsOf(deps, profileId, await deps.repo.listItems(list.id));
  return { ...summaryOf(list, items.length, profileId), items };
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
  return { ...summaryOf(list, 0, profileId), items: [] };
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
    await checkTarget(deps, profileId, input);
  }
  const updated: SavedList = {
    ...list,
    name: input.name,
    visibility: input.visibility,
    tripId: input.tripId,
  };
  await deps.repo.updateList(updated);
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
