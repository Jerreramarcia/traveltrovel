import type { AcceptanceRepository } from "../application/acceptance-repository.js";
import type { Acceptance } from "../domain/acceptance.js";

export class InMemoryAcceptanceRepository implements AcceptanceRepository {
  private readonly rows = new Map<string, Acceptance>();

  insertMany(acceptances: Acceptance[]): Promise<void> {
    for (const a of acceptances) {
      const key = JSON.stringify([a.profileId, a.document, a.version]);
      if (!this.rows.has(key)) this.rows.set(key, { ...a });
    }
    return Promise.resolve();
  }

  listByProfile(profileId: string): Promise<Acceptance[]> {
    const own = [...this.rows.values()].filter((a) => a.profileId === profileId);
    own.sort(
      (a, b) =>
        a.acceptedAt.getTime() - b.acceptedAt.getTime() ||
        (a.document + a.version).localeCompare(b.document + b.version),
    );
    return Promise.resolve(own);
  }
}
