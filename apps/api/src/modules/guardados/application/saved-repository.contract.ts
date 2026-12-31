import { afterEach, describe, expect, it } from "vitest";
import type { ListItem, SavedList, SavedPlace } from "../domain/saved.js";
import type { SavedRepository } from "./saved-repository.js";

type Subject = { repo: SavedRepository; cleanup(): Promise<void> };

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_ID_PREFIX = "00000000-0000-7000-8d00-";

let counter = 0;
const nextId = () => `${TEST_ID_PREFIX}${String(++counter).padStart(12, "0")}`;
const at = (n: number) => new Date(Date.UTC(2026, 11, 20, 12, 0, n));

const place = (profileId: string, overrides: Partial<SavedPlace> = {}): SavedPlace => ({
  id: nextId(),
  profileId,
  planId: nextId(),
  stopId: nextId(),
  planTitle: "Lisboa",
  name: "Miradouro",
  kind: "mirador",
  neighborhood: "Graça",
  lat: 38.7167,
  lng: -9.1303,
  createdAt: at(0),
  ...overrides,
});

const list = (profileId: string, overrides: Partial<SavedList> = {}): SavedList => ({
  id: nextId(),
  profileId,
  name: "Lista",
  visibility: "private",
  tripId: null,
  createdAt: at(0),
  ...overrides,
});

const item = (listId: string, target: { planId: string } | { placeId: string }): ListItem => ({
  id: nextId(),
  listId,
  planId: "planId" in target ? target.planId : null,
  placeId: "placeId" in target ? target.placeId : null,
  createdAt: at(0),
});

export function describeSavedRepositoryContract(name: string, create: () => Promise<Subject>) {
  describe(`SavedRepository (${name})`, () => {
    let subject: Subject;
    afterEach(async () => {
      await subject.cleanup();
    });
    const make = async () => {
      subject = await create();
      return subject.repo;
    };

    it("guardar un plan dos veces deja uno; los más recientes primero", async () => {
      const repo = await make();
      const me = nextId();
      const [a, b] = [nextId(), nextId()];
      await repo.savePlan(me, a, at(1));
      await repo.savePlan(me, b, at(2));
      await repo.savePlan(me, a, at(3));
      expect(await repo.listSavedPlanIds(me)).toEqual([b, a]);
      expect(await repo.isPlanSaved(me, a)).toBe(true);
      await repo.unsavePlan(me, a);
      expect(await repo.isPlanSaved(me, a)).toBe(false);
      expect(await repo.isPlanSaved(nextId(), b)).toBe(false);
    });

    it("un lugar se busca por plan y parada; borrarlo lo quita de las listas", async () => {
      const repo = await make();
      const me = nextId();
      const p = place(me);
      await repo.insertPlace(p);
      expect(await repo.findPlace(me, p.planId, p.stopId)).toMatchObject({
        id: p.id,
        name: "Miradouro",
      });
      expect(await repo.findPlace(nextId(), p.planId, p.stopId)).toBeNull();
      const l = list(me);
      await repo.insertList(l);
      await repo.addItem(item(l.id, { placeId: p.id }));
      await repo.deletePlace(nextId(), p.id);
      expect(await repo.listItems(l.id)).toHaveLength(1);
      await repo.deletePlace(me, p.id);
      expect(await repo.listItems(l.id)).toEqual([]);
      expect(await repo.listPlaces(me)).toEqual([]);
    });

    it("insertar el mismo lugar dos veces devuelve el que ya estaba", async () => {
      const repo = await make();
      const me = nextId();
      const first = place(me);
      await repo.insertPlace(first);
      const second = await repo.insertPlace({ ...first, id: nextId(), name: "Otro" });
      expect(second.id).toBe(first.id);
      expect(await repo.listPlaces(me)).toHaveLength(1);
    });

    it("listListsCreatedBy da todas las que creó, de grupo o no", async () => {
      const repo = await make();
      const [me, other, trip] = [nextId(), nextId(), nextId()];
      const a = list(me);
      const b = list(me, { visibility: "trip", tripId: trip, createdAt: at(1) });
      await repo.insertList(a);
      await repo.insertList(b);
      await repo.insertList(list(other));
      expect((await repo.listListsCreatedBy(me)).map((l) => l.id)).toEqual([a.id, b.id]);
    });

    it("añadir dos veces lo mismo a una lista deja un elemento; en dos listas, uno en cada una", async () => {
      const repo = await make();
      const me = nextId();
      const [l1, l2] = [list(me), list(me)];
      await repo.insertList(l1);
      await repo.insertList(l2);
      const planId = nextId();
      const first = await repo.addItem(item(l1.id, { planId }));
      const again = await repo.addItem(item(l1.id, { planId }));
      await repo.addItem(item(l2.id, { planId }));
      expect(again.id).toBe(first.id);
      expect(await repo.listItems(l1.id)).toHaveLength(1);
      expect(await repo.deleteItem(l1.id, first.id)).toBe(true);
      expect(await repo.deleteItem(l1.id, first.id)).toBe(false);
      expect(await repo.listItems(l2.id)).toHaveLength(1);
    });

    it("las listas de un usuario: las privadas suyas y las de grupo de sus viajes", async () => {
      const repo = await make();
      const [me, other, trip, otherTrip] = [nextId(), nextId(), nextId(), nextId()];
      const mine = list(me, { createdAt: at(1) });
      const group = list(other, { visibility: "trip", tripId: trip, createdAt: at(2) });
      const foreign = list(other, { visibility: "trip", tripId: otherTrip });
      const theirs = list(other);
      for (const l of [mine, group, foreign, theirs]) await repo.insertList(l);
      await repo.addItem(item(group.id, { planId: nextId() }));
      const seen = await repo.listListsFor(me, [trip]);
      expect(seen.map((l) => [l.id, l.itemCount])).toEqual([
        [mine.id, 0],
        [group.id, 1],
      ]);
    });

    it("borrar un viaje deja sus listas como privadas de su creador, con sus elementos", async () => {
      const repo = await make();
      const [creator, trip] = [nextId(), nextId()];
      const group = list(creator, { visibility: "trip", tripId: trip });
      await repo.insertList(group);
      await repo.addItem(item(group.id, { planId: nextId() }));
      await repo.convertTripLists(trip);
      expect(await repo.findList(group.id)).toMatchObject({ visibility: "private", tripId: null });
      expect(await repo.listItems(group.id)).toHaveLength(1);
      expect((await repo.listListsFor(creator, [])).map((l) => l.id)).toEqual([group.id]);
    });

    it("borrar una cuenta quita sus planes, lugares y listas, y sus lugares de las listas ajenas", async () => {
      const repo = await make();
      const [me, other, trip] = [nextId(), nextId(), nextId()];
      await repo.savePlan(me, nextId(), at(1));
      const p = place(me);
      await repo.insertPlace(p);
      const mine = list(me);
      const shared = list(other, { visibility: "trip", tripId: trip });
      await repo.insertList(mine);
      await repo.insertList(shared);
      await repo.addItem(item(shared.id, { placeId: p.id }));
      await repo.addItem(item(shared.id, { planId: nextId() }));
      await repo.deleteProfile(me);
      expect(await repo.listSavedPlanIds(me)).toEqual([]);
      expect(await repo.listPlaces(me)).toEqual([]);
      expect(await repo.findList(mine.id)).toBeNull();
      expect(await repo.listItems(shared.id)).toHaveLength(1);
    });

    it("renombrar y cambiar la visibilidad se guardan", async () => {
      const repo = await make();
      const [me, trip] = [nextId(), nextId()];
      const l = list(me);
      await repo.insertList(l);
      await repo.updateList({ ...l, name: "Otra", visibility: "trip", tripId: trip });
      expect(await repo.findList(l.id)).toMatchObject({
        name: "Otra",
        visibility: "trip",
        tripId: trip,
      });
      await repo.deleteList(l.id);
      expect(await repo.findList(l.id)).toBeNull();
    });

    it("las listas públicas: las ve su dueña entre las suyas y salen por listPublicListsBy", async () => {
      const repo = await make();
      const [me, other] = [nextId(), nextId()];
      const first = list(me, { visibility: "public", name: "Lisboa", createdAt: at(1) });
      const second = list(me, { visibility: "public", name: "Oporto", createdAt: at(2) });
      const hidden = list(me, { createdAt: at(3) });
      const foreign = list(other, { visibility: "public", createdAt: at(4) });
      for (const l of [second, first, hidden, foreign]) await repo.insertList(l);
      expect((await repo.listListsFor(me, [])).map((l) => l.id)).toEqual([
        first.id,
        second.id,
        hidden.id,
      ]);
      expect((await repo.listListsFor(other, [])).map((l) => l.id)).toEqual([foreign.id]);
      expect((await repo.listPublicListsBy(me)).map((l) => l.id)).toEqual([first.id, second.id]);
      expect(await repo.listPublicListsBy(nextId())).toEqual([]);
    });

    it("moderateList la pasa a «Solo yo» con la marca; un guardado que la haría pública no entra", async () => {
      const repo = await make();
      const me = nextId();
      const pub = list(me, { visibility: "public", name: "Lisboa" });
      await repo.insertList(pub);
      expect(await repo.findList(pub.id)).toEqual(pub);
      const moderated = { ...pub, visibility: "private" as const, moderatedAt: at(9) };
      expect(await repo.moderateList(pub.id, at(9))).toEqual(moderated);
      expect(await repo.findList(pub.id)).toEqual(moderated);
      // Su dueña guarda con lo que leyó antes de la retirada (pública): no deshace la moderación.
      expect(await repo.updateList({ ...pub, name: "Otra" })).toBe(false);
      expect(await repo.findList(pub.id)).toEqual(moderated);
      // Renombrarla como «Solo yo» sí, y la marca se queda.
      expect(await repo.updateList({ ...pub, name: "Otra", visibility: "private" })).toBe(true);
      expect(await repo.findList(pub.id)).toEqual({ ...moderated, name: "Otra" });
      expect(await repo.updateList({ ...list(me), name: "No existe" })).toBe(false);
      expect(await repo.moderateList(nextId(), at(9))).toBeNull();
    });

    it("makePublicListsPrivate pasa a «Solo yo» solo las públicas de esa persona, con sus elementos", async () => {
      const repo = await make();
      const [me, other, trip] = [nextId(), nextId(), nextId()];
      const pub = list(me, { visibility: "public" });
      const shared = list(me, { visibility: "trip", tripId: trip });
      const foreign = list(other, { visibility: "public" });
      for (const l of [pub, shared, foreign]) await repo.insertList(l);
      await repo.addItem(item(pub.id, { planId: nextId() }));
      await repo.makePublicListsPrivate(me);
      expect(await repo.findList(pub.id)).toMatchObject({ visibility: "private", tripId: null });
      expect(await repo.findList(shared.id)).toMatchObject({ visibility: "trip", tripId: trip });
      expect(await repo.findList(foreign.id)).toMatchObject({ visibility: "public" });
      expect(await repo.listItems(pub.id)).toHaveLength(1);
      expect(await repo.listPublicListsBy(me)).toEqual([]);
    });
  });
}
