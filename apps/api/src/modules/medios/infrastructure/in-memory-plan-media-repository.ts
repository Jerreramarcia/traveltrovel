import type { PlanMediaRepository } from "../application/plan-media-repository.js";
import type { PlanMedia, PlanPeople } from "../domain/plan-media.js";

export class InMemoryPlanMediaRepository implements PlanMediaRepository {
  private readonly items = new Map<string, PlanMedia>();

  insertMany(items: PlanMedia[]): Promise<void> {
    const ids = new Set<string>();
    for (const item of items) {
      if (this.items.has(item.id) || ids.has(item.id)) {
        return Promise.reject(new Error("Ya hay un medio de plan con ese id"));
      }
      ids.add(item.id);
    }
    for (const item of items) this.items.set(item.id, { ...item });
    return Promise.resolve();
  }

  find(id: string): Promise<PlanMedia | null> {
    const found = this.items.get(id);
    return Promise.resolve(found ? { ...found } : null);
  }

  listForPlan(planId: string, version: number): Promise<PlanMedia[]> {
    return Promise.resolve(
      [...this.items.values()]
        .filter((m) => m.planId === planId && m.version === version)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        .map((m) => ({ ...m })),
    );
  }

  listBySources(sourceMediaIds: string[]): Promise<PlanMedia[]> {
    const wanted = new Set(sourceMediaIds);
    return Promise.resolve(
      [...this.items.values()]
        .filter(
          (m) =>
            (m.sourceMediaId !== null && wanted.has(m.sourceMediaId)) ||
            (m.blurredFrom !== null && wanted.has(m.blurredFrom)),
        )
        .map((m) => ({ ...m })),
    );
  }

  deleteVersion(planId: string, version: number): Promise<void> {
    for (const [id, m] of this.items) {
      if (m.planId === planId && m.version === version) this.items.delete(id);
    }
    return Promise.resolve();
  }

  deletePlan(planId: string): Promise<void> {
    for (const [id, m] of this.items) if (m.planId === planId) this.items.delete(id);
    return Promise.resolve();
  }

  deleteMany(ids: string[]): Promise<void> {
    for (const id of ids) this.items.delete(id);
    return Promise.resolve();
  }

  updatePlacement(
    items: { id: string; stopId: string | null; position: number; people: PlanPeople }[],
  ): Promise<void> {
    for (const { id, ...placement } of items) {
      const found = this.items.get(id);
      if (found) this.items.set(id, { ...found, ...placement });
    }
    return Promise.resolve();
  }

  totalBytes(): Promise<number> {
    return Promise.resolve([...this.items.values()].reduce((sum, m) => sum + m.size, 0));
  }
}
