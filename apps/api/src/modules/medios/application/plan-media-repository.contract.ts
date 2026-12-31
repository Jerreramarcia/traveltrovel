import { afterEach, describe, expect, it } from "vitest";
import type { PlanMedia } from "../domain/plan-media.js";
import type { PlanMediaRepository } from "./plan-media-repository.js";

type Subject = { repo: PlanMediaRepository; cleanup(): Promise<void> };

const NOW = new Date("2026-12-20T10:00:00.000Z");

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_PLAN_MEDIA_ID_PREFIX = "00000000-0000-7000-8d03-";

let counter = 0;
const nextId = () => `${TEST_PLAN_MEDIA_ID_PREFIX}${String(++counter).padStart(12, "0")}`;

function newItem(overrides: Partial<PlanMedia> = {}): PlanMedia {
  const id = overrides.id ?? nextId();
  const planId = overrides.planId ?? nextId();
  const version = overrides.version ?? 1;
  return {
    id,
    planId,
    version,
    stopId: nextId(),
    kind: "photo",
    storageKey: `plans/${planId}/${String(version)}/${id}`,
    thumbOrPosterKey: `plans/${planId}/${String(version)}/${id}-thumb`,
    width: 2048,
    height: 1536,
    durationSeconds: null,
    size: 800_000,
    position: 0,
    sourceMediaId: nextId(),
    blurredFrom: null,
    people: "none",
    createdAt: NOW,
    ...overrides,
  };
}

/** La misma batería para cada implementación de `PlanMediaRepository`. */
export function describePlanMediaRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`PlanMediaRepository contract (${name})`, () => {
    let subject: Subject | undefined;
    const make = async () => {
      subject = await makeSubject();
      return subject.repo;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    it("guarda y lee medios, también un vídeo y una foto sin origen", async () => {
      const repo = await make();
      const photo = newItem();
      const video = newItem({
        kind: "video",
        durationSeconds: 12.5,
        stopId: null,
        sourceMediaId: null,
        blurredFrom: nextId(),
        people: "permission",
      });
      await repo.insertMany([photo, video]);
      expect(await repo.find(photo.id)).toEqual(photo);
      expect(await repo.find(video.id)).toEqual(video);
      expect(await repo.find(nextId())).toBeNull();
    });

    it("listForPlan da solo esa versión por position y luego id", async () => {
      const repo = await make();
      const planId = nextId();
      const b = newItem({ planId, position: 1 });
      const a = newItem({ planId, position: 0 });
      const v2 = newItem({ planId, version: 2 });
      await repo.insertMany([b, a, v2]);
      expect((await repo.listForPlan(planId, 1)).map((m) => m.id)).toEqual([a.id, b.id]);
      expect((await repo.listForPlan(planId, 2)).map((m) => m.id)).toEqual([v2.id]);
    });

    it("deleteVersion y deletePlan borran solo lo suyo", async () => {
      const repo = await make();
      const planId = nextId();
      const v1 = newItem({ planId });
      const v2 = newItem({ planId, version: 2 });
      const other = newItem();
      await repo.insertMany([v1, v2, other]);
      await repo.deleteVersion(planId, 1);
      expect(await repo.listForPlan(planId, 1)).toEqual([]);
      expect(await repo.find(v2.id)).toEqual(v2);
      await repo.deletePlan(planId);
      expect(await repo.find(v2.id)).toBeNull();
      expect(await repo.find(other.id)).toEqual(other);
    });

    it("deleteMany borra solo esos ids y updatePlacement cambia parada, posición y personas", async () => {
      const repo = await make();
      const planId = nextId();
      const a = newItem({ planId, position: 0 });
      const b = newItem({ planId, position: 1 });
      const c = newItem({ planId, position: 2 });
      await repo.insertMany([a, b, c]);
      const stopId = nextId();
      await repo.updatePlacement([{ id: c.id, stopId, position: 0, people: "permission" }]);
      expect(await repo.find(c.id)).toEqual({ ...c, stopId, position: 0, people: "permission" });
      expect(await repo.find(a.id)).toEqual(a);
      await repo.deleteMany([a.id, nextId()]);
      expect(await repo.find(a.id)).toBeNull();
      expect((await repo.listForPlan(planId, 1)).map((m) => m.id)).toEqual([c.id, b.id]);
      await repo.deleteMany([]);
    });

    it("listBySources da las copias y las difuminadas de esas fotos del viaje, de cualquier plan", async () => {
      const repo = await make();
      const [x, y] = [nextId(), nextId()];
      const copy = newItem({ sourceMediaId: x });
      const again = newItem({ sourceMediaId: x, version: 2 });
      const blurred = newItem({ sourceMediaId: null, blurredFrom: y });
      const unrelated = newItem();
      await repo.insertMany([copy, again, blurred, unrelated]);
      const found = await repo.listBySources([x, y]);
      expect(found.map((m) => m.id).sort()).toEqual([copy.id, again.id, blurred.id].sort());
      expect(await repo.listBySources([])).toEqual([]);
    });

    it("insertMany es todo o nada", async () => {
      const repo = await make();
      const planId = nextId();
      const ok = newItem({ planId });
      const dup = newItem({ planId });
      await expect(repo.insertMany([ok, dup, { ...dup }])).rejects.toBeDefined();
      expect(await repo.listForPlan(planId, 1)).toEqual([]);
    });

    it("totalBytes suma los tamaños (la base compartida solo permite comparar la diferencia)", async () => {
      const repo = await make();
      const before = await repo.totalBytes();
      await repo.insertMany([newItem({ size: 1_000_000 }), newItem({ size: 2_000_000_000 })]);
      expect((await repo.totalBytes()) - before).toBe(2_001_000_000);
    });
  });
}
