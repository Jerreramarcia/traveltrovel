import { afterEach, describe, expect, it } from "vitest";
import { buildPlan, nextVersion } from "../testing/fixtures.js";
import type { PlanRepository } from "./plan-repository.js";

type Subject = { repo: PlanRepository; cleanup(): Promise<void> };

/** La misma batería para cada implementación de `PlanRepository`. */
export function describePlanRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`PlanRepository contract (${name})`, () => {
    let subject: Subject | undefined;
    const make = async () => {
      subject = await makeSubject();
      return subject.repo;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    it("guarda un plan con sus versiones, días y paradas, y lo lee entero", async () => {
      const repo = await make();
      const { plan, versions } = buildPlan({
        title: "Lisboa en 3 días",
        city: "Lisboa",
        withExcursion: true,
        slug: "lisboa-contrato",
      });
      const second = nextVersion(versions[0] as (typeof versions)[0], { title: "Lisboa 2" });
      await repo.insert({ ...plan, currentVersion: 2 }, [...versions, second]);

      expect(await repo.findById(plan.id)).toEqual({ ...plan, currentVersion: 2 });
      expect(await repo.getVersion(plan.id, 1)).toEqual(versions[0]);
      const read2 = await repo.getVersion(plan.id, 2);
      expect(read2?.title).toBe("Lisboa 2");
      expect(read2?.state).toBe("draft");
      expect(await repo.getVersion(plan.id, 3)).toBeNull();
      expect(await repo.findById("00000000-0000-7000-8d05-ffffffffffff")).toBeNull();
    });

    it("conserva el orden de días y paradas y los campos opcionales", async () => {
      const repo = await make();
      const { plan, versions } = buildPlan({
        title: "Orden",
        city: "Roma",
        stopNames: ["B", "A", "C"],
        withExcursion: true,
      });
      const first = versions[0];
      if (!first) throw new Error("sin versión");
      const day1 = first.itinerary[0];
      if (!day1) throw new Error("sin día");
      const stops = day1.stops;
      stops[1] = { ...(stops[1] as (typeof stops)[0]), tip: null, travelToNext: null };
      await repo.insert(plan, versions);
      const read = await repo.getVersion(plan.id, 1);
      expect(read?.itinerary.map((d) => d.day)).toEqual([1, 2, 3]);
      expect(read?.itinerary[0]?.stops.map((s) => s.name)).toEqual(["B", "A", "C"]);
      expect(read?.itinerary[0]?.stops[1]?.tip).toBeNull();
      expect(read?.itinerary[0]?.stops[1]?.travelToNext).toBeNull();
      expect(read?.itinerary[0]?.excursion).toEqual({
        destination: "Sintra",
        mode: "tren",
        minutesOneWay: 40,
        why: "Palacios entre bosques.",
      });
      expect(read?.itinerary[1]?.excursion).toBeNull();
    });

    it("lista la tarjeta de la versión publicada en el orden pedido", async () => {
      const repo = await make();
      const a = buildPlan({ title: "A", city: "Lisboa", days: 3, categories: ["cultura"] });
      const b = buildPlan({ title: "B", city: "Kioto", days: 4, country: "JP", uses: 7 });
      const draft = buildPlan({ title: "C", city: "Roma", status: "draft" });
      await repo.insert(a.plan, a.versions);
      await repo.insert(b.plan, b.versions);
      await repo.insert(draft.plan, draft.versions);

      const rows = await repo.listSummaries([b.plan.id, draft.plan.id, a.plan.id]);
      // El borrador no tiene versión publicada: no sale.
      expect(rows.map((r) => r.plan.id)).toEqual([b.plan.id, a.plan.id]);
      expect(rows[0]?.version).toEqual({
        version: 1,
        title: "B",
        city: "Kioto",
        country: "JP",
        categories: ["cultura", "a-pie"],
        days: 4,
        stops: 3 + 3,
      });
      expect(rows[0]?.plan.uses).toBe(7);
      expect(rows[1]?.version.days).toBe(3);
      expect(await repo.listSummaries([])).toEqual([]);
    });

    it("lista la versión publicada aunque haya una versión siguiente en curso", async () => {
      const repo = await make();
      const { plan, versions } = buildPlan({ title: "V1", city: "Lisboa" });
      const second = nextVersion(versions[0] as (typeof versions)[0], { title: "V2" });
      await repo.insert({ ...plan, currentVersion: 2 }, [...versions, second]);
      const rows = await repo.listSummaries([plan.id]);
      expect(rows[0]?.version.title).toBe("V1");
    });

    it("actualiza el plan y dice si no existía", async () => {
      const repo = await make();
      const { plan, versions } = buildPlan({ title: "A", city: "Lisboa" });
      await repo.insert(plan, versions);
      const hidden = { ...plan, status: "hidden" as const, uses: 3, featured: true };
      expect(await repo.update(hidden)).toBe(true);
      expect(await repo.findById(plan.id)).toEqual(hidden);
      const ghost = buildPlan({ title: "X", city: "X" }).plan;
      expect(await repo.update(ghost)).toBe(false);
    });

    it("un viaje da como mucho un plan de profile; los de app no cuentan", async () => {
      const repo = await make();
      const trip = "00000000-0000-7000-8d05-aaaaaaaaaaaa";
      const author = "00000000-0000-7000-8d05-bbbbbbbbbbbb";
      const one = buildPlan({
        title: "Uno",
        city: "Lisboa",
        authorKind: "profile",
        authorProfileId: author,
        sourceTripId: trip,
      });
      const two = buildPlan({
        title: "Dos",
        city: "Lisboa",
        authorKind: "profile",
        authorProfileId: author,
        sourceTripId: trip,
      });
      await repo.insert(one.plan, one.versions);
      await expect(repo.insert(two.plan, two.versions)).rejects.toThrow();
      expect(await repo.findById(two.plan.id)).toBeNull();
      expect(await repo.getVersion(two.plan.id, 1)).toBeNull();
    });
  });
}
