import type { ListItem, SavedList, SavedPlace } from "../domain/saved.js";

export interface SavedRepository {
  /** Idempotente: guardar dos veces deja una fila. */
  savePlan(profileId: string, planId: string, at: Date): Promise<void>;
  unsavePlan(profileId: string, planId: string): Promise<void>;
  isPlanSaved(profileId: string, planId: string): Promise<boolean>;
  /** Los más recientes primero. */
  listSavedPlanIds(profileId: string): Promise<string[]>;

  /** Si ya había uno de esa parada (otra petición a la vez), devuelve el que había. */
  insertPlace(place: SavedPlace): Promise<SavedPlace>;
  findPlace(profileId: string, planId: string, stopId: string): Promise<SavedPlace | null>;
  getPlacesByIds(ids: string[]): Promise<SavedPlace[]>;
  /** Los más recientes primero. */
  listPlaces(profileId: string): Promise<SavedPlace[]>;
  /** Lo quita también de todas las listas. */
  deletePlace(profileId: string, placeId: string): Promise<void>;

  insertList(list: SavedList): Promise<void>;
  findList(listId: string): Promise<SavedList | null>;
  /**
   * Escribe nombre, visibilidad y viaje. `false` (sin tocar nada) si no existe o si la dejaría
   * pública estando retirada por la moderación (`moderatedAt`): un guardado que llega tarde no deshace
   * la retirada. Nunca cambia la marca.
   */
  updateList(list: SavedList): Promise<boolean>;
  /** Con sus elementos. */
  deleteList(listId: string): Promise<void>;
  /**
   * Las privadas y públicas de `profileId` y las de grupo de `tripIds`, con el número de
   * elementos, la más antigua primero.
   */
  listListsFor(
    profileId: string,
    tripIds: string[],
  ): Promise<(SavedList & { itemCount: number })[]>;

  /** Todas las listas que creó, también las de un viaje que ya dejó. */
  listListsCreatedBy(profileId: string): Promise<SavedList[]>;

  /** Idempotente: el mismo plan o lugar dos veces en una lista deja un elemento. */
  addItem(item: ListItem): Promise<ListItem>;
  listItems(listId: string): Promise<ListItem[]>;
  deleteItem(listId: string, itemId: string): Promise<boolean>;

  /** Sus listas públicas, la más antigua primero. */
  listPublicListsBy(profileId: string): Promise<SavedList[]>;
  /**
   * La moderación la retira: pasa a «Solo yo» y queda marcada (`moderatedAt`). Devuelve la lista
   * ya retirada, o `null` si no existe. `updateList` nunca borra la marca.
   */
  moderateList(listId: string, at: Date): Promise<SavedList | null>;
  /** Sus listas públicas pasan a «Solo yo», con sus elementos (apagó «Perfil público»). */
  makePublicListsPrivate(profileId: string): Promise<void>;

  /** Las listas de ese grupo pasan a ser «Solo yo» de quien las creó. */
  convertTripLists(tripId: string): Promise<void>;
  /** Todo lo de una cuenta: planes, lugares (y sus elementos) y las listas que creó. */
  deleteProfile(profileId: string): Promise<void>;
}
