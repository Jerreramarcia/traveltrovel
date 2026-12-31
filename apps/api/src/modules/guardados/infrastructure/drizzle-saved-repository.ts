import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { SavedRepository } from "../application/saved-repository.js";
import type { ListItem, ListVisibility, SavedList, SavedPlace } from "../domain/saved.js";
import { listItems, lists, savedPlaces, savedPlans } from "./schema.js";

const toPlace = (r: typeof savedPlaces.$inferSelect): SavedPlace => ({ ...r });
// Sin la clave `moderatedAt` si nunca se retiró: igual que la lista que se insertó.
const toList = ({ moderatedAt, ...r }: typeof lists.$inferSelect): SavedList => ({
  ...r,
  visibility: r.visibility as ListVisibility,
  ...(moderatedAt ? { moderatedAt } : {}),
});
const toItem = (r: typeof listItems.$inferSelect): ListItem => ({ ...r });

export class DrizzleSavedRepository implements SavedRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async savePlan(profileId: string, planId: string, at: Date): Promise<void> {
    await this.db
      .insert(savedPlans)
      .values({ profileId, planId, savedAt: at })
      .onConflictDoNothing();
  }

  async unsavePlan(profileId: string, planId: string): Promise<void> {
    await this.db
      .delete(savedPlans)
      .where(and(eq(savedPlans.profileId, profileId), eq(savedPlans.planId, planId)));
  }

  async isPlanSaved(profileId: string, planId: string): Promise<boolean> {
    const rows = await this.db
      .select({ planId: savedPlans.planId })
      .from(savedPlans)
      .where(and(eq(savedPlans.profileId, profileId), eq(savedPlans.planId, planId)))
      .limit(1);
    return rows.length > 0;
  }

  async listSavedPlanIds(profileId: string): Promise<string[]> {
    const rows = await this.db
      .select({ planId: savedPlans.planId })
      .from(savedPlans)
      .where(eq(savedPlans.profileId, profileId))
      .orderBy(desc(savedPlans.savedAt), desc(savedPlans.planId));
    return rows.map((r) => r.planId);
  }

  async insertPlace(place: SavedPlace): Promise<SavedPlace> {
    const [row] = await this.db.insert(savedPlaces).values(place).onConflictDoNothing().returning();
    if (row) return toPlace(row);
    // Otra petición guardó la misma parada a la vez: es la que vale.
    const existing = await this.findPlace(place.profileId, place.planId, place.stopId);
    if (!existing) throw new Error("saved place vanished after conflict");
    return existing;
  }

  async findPlace(profileId: string, planId: string, stopId: string): Promise<SavedPlace | null> {
    const [row] = await this.db
      .select()
      .from(savedPlaces)
      .where(
        and(
          eq(savedPlaces.profileId, profileId),
          eq(savedPlaces.planId, planId),
          eq(savedPlaces.stopId, stopId),
        ),
      );
    return row ? toPlace(row) : null;
  }

  async getPlacesByIds(ids: string[]): Promise<SavedPlace[]> {
    if (ids.length === 0) return [];
    return (await this.db.select().from(savedPlaces).where(inArray(savedPlaces.id, ids))).map(
      toPlace,
    );
  }

  async listPlaces(profileId: string): Promise<SavedPlace[]> {
    return (
      await this.db
        .select()
        .from(savedPlaces)
        .where(eq(savedPlaces.profileId, profileId))
        .orderBy(desc(savedPlaces.createdAt), desc(savedPlaces.id))
    ).map(toPlace);
  }

  async deletePlace(profileId: string, placeId: string): Promise<void> {
    // Sus elementos de lista se van en cascada.
    await this.db
      .delete(savedPlaces)
      .where(and(eq(savedPlaces.id, placeId), eq(savedPlaces.profileId, profileId)));
  }

  async insertList(list: SavedList): Promise<void> {
    await this.db.insert(lists).values(list);
  }

  async findList(listId: string): Promise<SavedList | null> {
    const [row] = await this.db.select().from(lists).where(eq(lists.id, listId));
    return row ? toList(row) : null;
  }

  async updateList(list: SavedList): Promise<boolean> {
    const updated = await this.db
      .update(lists)
      .set({ name: list.name, visibility: list.visibility, tripId: list.tripId })
      .where(
        and(
          eq(lists.id, list.id),
          // Una retirada por la moderación no vuelve a ser pública.
          list.visibility === "public" ? isNull(lists.moderatedAt) : undefined,
        ),
      )
      .returning({ id: lists.id });
    return updated.length > 0;
  }

  async deleteList(listId: string): Promise<void> {
    await this.db.delete(lists).where(eq(lists.id, listId));
  }

  async listListsFor(
    profileId: string,
    tripIds: string[],
  ): Promise<(SavedList & { itemCount: number })[]> {
    const mine = and(
      inArray(lists.visibility, ["private", "public"]),
      eq(lists.profileId, profileId),
    );
    const where =
      tripIds.length > 0
        ? or(mine, and(eq(lists.visibility, "trip"), inArray(lists.tripId, tripIds)))
        : mine;
    const rows = await this.db
      .select({
        list: lists,
        // Con el nombre completo: dentro de la subconsulta, `id` a secas sería el del elemento.
        itemCount: sql<number>`(select count(*)::int from "guardados"."list_items" li where li."list_id" = "guardados"."lists"."id")`,
      })
      .from(lists)
      .where(where)
      .orderBy(asc(lists.createdAt), asc(lists.id));
    return rows.map((r) => ({ ...toList(r.list), itemCount: r.itemCount }));
  }

  async listListsCreatedBy(profileId: string): Promise<SavedList[]> {
    return (
      await this.db
        .select()
        .from(lists)
        .where(eq(lists.profileId, profileId))
        .orderBy(asc(lists.createdAt), asc(lists.id))
    ).map(toList);
  }

  async addItem(item: ListItem): Promise<ListItem> {
    await this.db.insert(listItems).values(item).onConflictDoNothing();
    const [row] = await this.db
      .select()
      .from(listItems)
      .where(
        and(
          eq(listItems.listId, item.listId),
          item.planId !== null
            ? eq(listItems.planId, item.planId)
            : eq(listItems.placeId, item.placeId as string),
        ),
      );
    return toItem(row as typeof listItems.$inferSelect);
  }

  async listItems(listId: string): Promise<ListItem[]> {
    return (
      await this.db
        .select()
        .from(listItems)
        .where(eq(listItems.listId, listId))
        .orderBy(asc(listItems.createdAt), asc(listItems.id))
    ).map(toItem);
  }

  async deleteItem(listId: string, itemId: string): Promise<boolean> {
    const gone = await this.db
      .delete(listItems)
      .where(and(eq(listItems.listId, listId), eq(listItems.id, itemId)))
      .returning({ id: listItems.id });
    return gone.length > 0;
  }

  async listPublicListsBy(profileId: string): Promise<SavedList[]> {
    return (
      await this.db
        .select()
        .from(lists)
        .where(and(eq(lists.visibility, "public"), eq(lists.profileId, profileId)))
        .orderBy(asc(lists.createdAt), asc(lists.id))
    ).map(toList);
  }

  async moderateList(listId: string, at: Date): Promise<SavedList | null> {
    const [row] = await this.db
      .update(lists)
      .set({ visibility: "private", moderatedAt: at })
      .where(eq(lists.id, listId))
      .returning();
    return row ? toList(row) : null;
  }

  async makePublicListsPrivate(profileId: string): Promise<void> {
    await this.db
      .update(lists)
      .set({ visibility: "private" })
      .where(and(eq(lists.visibility, "public"), eq(lists.profileId, profileId)));
  }

  async convertTripLists(tripId: string): Promise<void> {
    await this.db
      .update(lists)
      .set({ visibility: "private", tripId: null })
      .where(and(eq(lists.visibility, "trip"), eq(lists.tripId, tripId)));
  }

  async deleteProfile(profileId: string): Promise<void> {
    await this.db.delete(savedPlans).where(eq(savedPlans.profileId, profileId));
    // Los elementos de lista de sus lugares y de sus listas se van en cascada.
    await this.db.delete(savedPlaces).where(eq(savedPlaces.profileId, profileId));
    await this.db.delete(lists).where(eq(lists.profileId, profileId));
  }
}
