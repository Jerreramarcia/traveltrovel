import type { ListItem, SavedList, SavedPlace } from "../domain/saved.js";
import type { SavedRepository } from "../application/saved-repository.js";

export class InMemorySavedRepository implements SavedRepository {
  private readonly plans: { profileId: string; planId: string; at: Date }[] = [];
  private places: SavedPlace[] = [];
  private lists: SavedList[] = [];
  private items: ListItem[] = [];

  savePlan(profileId: string, planId: string, at: Date): Promise<void> {
    if (!this.plans.some((p) => p.profileId === profileId && p.planId === planId)) {
      this.plans.push({ profileId, planId, at });
    }
    return Promise.resolve();
  }

  unsavePlan(profileId: string, planId: string): Promise<void> {
    const i = this.plans.findIndex((p) => p.profileId === profileId && p.planId === planId);
    if (i >= 0) this.plans.splice(i, 1);
    return Promise.resolve();
  }

  isPlanSaved(profileId: string, planId: string): Promise<boolean> {
    return Promise.resolve(
      this.plans.some((p) => p.profileId === profileId && p.planId === planId),
    );
  }

  listSavedPlanIds(profileId: string): Promise<string[]> {
    return Promise.resolve(
      this.plans
        .filter((p) => p.profileId === profileId)
        .map((p, order) => ({ ...p, order }))
        .sort((a, b) => b.at.getTime() - a.at.getTime() || b.order - a.order)
        .map((p) => p.planId),
    );
  }

  insertPlace(place: SavedPlace): Promise<SavedPlace> {
    const existing = this.places.find(
      (p) =>
        p.profileId === place.profileId && p.planId === place.planId && p.stopId === place.stopId,
    );
    if (existing) return Promise.resolve({ ...existing });
    this.places.push({ ...place });
    return Promise.resolve({ ...place });
  }

  findPlace(profileId: string, planId: string, stopId: string): Promise<SavedPlace | null> {
    const found = this.places.find(
      (p) => p.profileId === profileId && p.planId === planId && p.stopId === stopId,
    );
    return Promise.resolve(found ? { ...found } : null);
  }

  getPlacesByIds(ids: string[]): Promise<SavedPlace[]> {
    return Promise.resolve(this.places.filter((p) => ids.includes(p.id)).map((p) => ({ ...p })));
  }

  listPlaces(profileId: string): Promise<SavedPlace[]> {
    return Promise.resolve(
      this.places
        .map((p, order) => ({ p, order }))
        .filter(({ p }) => p.profileId === profileId)
        .sort((a, b) => b.p.createdAt.getTime() - a.p.createdAt.getTime() || b.order - a.order)
        .map(({ p }) => ({ ...p })),
    );
  }

  deletePlace(profileId: string, placeId: string): Promise<void> {
    const place = this.places.find((p) => p.id === placeId && p.profileId === profileId);
    if (!place) return Promise.resolve();
    this.places = this.places.filter((p) => p !== place);
    this.items = this.items.filter((i) => i.placeId !== placeId);
    return Promise.resolve();
  }

  insertList(list: SavedList): Promise<void> {
    this.lists.push({ ...list });
    return Promise.resolve();
  }

  findList(listId: string): Promise<SavedList | null> {
    const found = this.lists.find((l) => l.id === listId);
    return Promise.resolve(found ? { ...found } : null);
  }

  updateList(list: SavedList): Promise<boolean> {
    const current = this.lists.find((l) => l.id === list.id);
    // Como en Postgres: una retirada por la moderación no vuelve a ser pública.
    if (!current || (list.visibility === "public" && current.moderatedAt)) {
      return Promise.resolve(false);
    }
    // La marca de la moderación no la cambia quien edita.
    this.lists = this.lists.map((l) => {
      if (l.id !== list.id) return l;
      const next: SavedList = { ...list };
      delete next.moderatedAt;
      return l.moderatedAt ? { ...next, moderatedAt: l.moderatedAt } : next;
    });
    return Promise.resolve(true);
  }

  deleteList(listId: string): Promise<void> {
    this.lists = this.lists.filter((l) => l.id !== listId);
    this.items = this.items.filter((i) => i.listId !== listId);
    return Promise.resolve();
  }

  listListsFor(
    profileId: string,
    tripIds: string[],
  ): Promise<(SavedList & { itemCount: number })[]> {
    return Promise.resolve(
      this.lists
        .filter((l) =>
          l.visibility !== "trip"
            ? l.profileId === profileId
            : l.tripId !== null && tripIds.includes(l.tripId),
        )
        .map((l, order) => ({ l, order }))
        .sort((a, b) => a.l.createdAt.getTime() - b.l.createdAt.getTime() || a.order - b.order)
        .map(({ l }) => ({ ...l, itemCount: this.items.filter((i) => i.listId === l.id).length })),
    );
  }

  listListsCreatedBy(profileId: string): Promise<SavedList[]> {
    return Promise.resolve(
      this.lists.filter((l) => l.profileId === profileId).map((l) => ({ ...l })),
    );
  }

  addItem(item: ListItem): Promise<ListItem> {
    const existing = this.items.find(
      (i) =>
        i.listId === item.listId &&
        (item.planId !== null ? i.planId === item.planId : i.placeId === item.placeId),
    );
    if (existing) return Promise.resolve({ ...existing });
    this.items.push({ ...item });
    return Promise.resolve({ ...item });
  }

  listItems(listId: string): Promise<ListItem[]> {
    return Promise.resolve(this.items.filter((i) => i.listId === listId).map((i) => ({ ...i })));
  }

  deleteItem(listId: string, itemId: string): Promise<boolean> {
    const before = this.items.length;
    this.items = this.items.filter((i) => !(i.listId === listId && i.id === itemId));
    return Promise.resolve(this.items.length < before);
  }

  listPublicListsBy(profileId: string): Promise<SavedList[]> {
    return Promise.resolve(
      this.lists
        .map((l, order) => ({ l, order }))
        .filter(({ l }) => l.visibility === "public" && l.profileId === profileId)
        .sort((a, b) => a.l.createdAt.getTime() - b.l.createdAt.getTime() || a.order - b.order)
        .map(({ l }) => ({ ...l })),
    );
  }

  moderateList(listId: string, at: Date): Promise<SavedList | null> {
    const found = this.lists.find((l) => l.id === listId);
    if (!found) return Promise.resolve(null);
    found.visibility = "private";
    found.moderatedAt = at;
    return Promise.resolve({ ...found });
  }

  makePublicListsPrivate(profileId: string): Promise<void> {
    this.lists = this.lists.map((l) =>
      l.visibility === "public" && l.profileId === profileId
        ? { ...l, visibility: "private" as const }
        : l,
    );
    return Promise.resolve();
  }

  convertTripLists(tripId: string): Promise<void> {
    this.lists = this.lists.map((l) =>
      l.visibility === "trip" && l.tripId === tripId
        ? { ...l, visibility: "private" as const, tripId: null }
        : l,
    );
    return Promise.resolve();
  }

  deleteProfile(profileId: string): Promise<void> {
    this.plans.splice(0, this.plans.length, ...this.plans.filter((p) => p.profileId !== profileId));
    const placeIds = new Set(this.places.filter((p) => p.profileId === profileId).map((p) => p.id));
    const listIds = new Set(this.lists.filter((l) => l.profileId === profileId).map((l) => l.id));
    this.places = this.places.filter((p) => p.profileId !== profileId);
    this.lists = this.lists.filter((l) => l.profileId !== profileId);
    this.items = this.items.filter(
      (i) => !listIds.has(i.listId) && !(i.placeId !== null && placeIds.has(i.placeId)),
    );
    return Promise.resolve();
  }
}
