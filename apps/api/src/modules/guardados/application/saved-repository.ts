import type { ListItem, SavedList, SavedPlace } from "../domain/saved.js";

export interface SavedRepository {
  /** Idempotente: guardar dos veces deja una fila. */
  savePlan(profileId: string, planId: string, at: Date): Promise<void>;
  unsavePlan(profileId: string, planId: string): Promise<void>;
  isPlanSaved(profileId: string, planId: string): Promise<boolean>;
  /** Los más recientes primero. */
  listSavedPlanIds(profileId: string): Promise<string[]>;

  insertPlace(place: SavedPlace): Promise<void>;
  findPlace(profileId: string, planId: string, stopId: string): Promise<SavedPlace | null>;
  getPlacesByIds(ids: string[]): Promise<SavedPlace[]>;
  /** Los más recientes primero. */
  listPlaces(profileId: string): Promise<SavedPlace[]>;
  /** Lo quita también de todas las listas. */
  deletePlace(profileId: string, placeId: string): Promise<void>;

  insertList(list: SavedList): Promise<void>;
  findList(listId: string): Promise<SavedList | null>;
  updateList(list: SavedList): Promise<void>;
  /** Con sus elementos. */
  deleteList(listId: string): Promise<void>;
  /** Las privadas de `profileId` y las de grupo de `tripIds`, con el número de elementos. */
  listListsFor(
    profileId: string,
    tripIds: string[],
  ): Promise<(SavedList & { itemCount: number })[]>;

  /** Idempotente: el mismo plan o lugar dos veces en una lista deja un elemento. */
  addItem(item: ListItem): Promise<ListItem>;
  listItems(listId: string): Promise<ListItem[]>;
  deleteItem(listId: string, itemId: string): Promise<boolean>;

  /** Las listas de ese grupo pasan a ser «Solo yo» de quien las creó. */
  convertTripLists(tripId: string): Promise<void>;
  /** Todo lo de una cuenta: planes, lugares (y sus elementos) y las listas que creó. */
  deleteProfile(profileId: string): Promise<void>;
}
