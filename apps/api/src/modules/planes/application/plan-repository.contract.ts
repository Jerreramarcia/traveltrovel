import { afterEach, describe, expect, it } from "vitest";
import { buildDraft, buildPlan, nextTestId, nextVersion } from "../testing/fixtures.js";
import type { PlanRepository } from "./plan-repository.js";

type Subject = { repo: PlanRepository; cleanup(): Promise<void> };

/** La misma batería para cada implementación de `PlanRepository`. */
/** Instantes de prueba en orden: AT(1) < AT(2) < … */
const AT = (n: number) => new Date(Date.UTC(2027, 0, 1, 12, 0, n));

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
      stops[0] = {
        ...(stops[0] as (typeof stops)[0]),
        travelToNext: { mode: "a pie", minutes: 5, note: "Sube por la calle de los faroles." },
      };
      stops[2] = {
        ...(stops[2] as (typeof stops)[0]),
        travelToNext: { mode: "a pie", minutes: 5, note: null },
      };
      stops[1] = { ...(stops[1] as (typeof stops)[0]), tip: null, travelToNext: null };
      await repo.insert(plan, versions);
      const read = await repo.getVersion(plan.id, 1);
      expect(read?.itinerary.map((d) => d.day)).toEqual([1, 2, 3]);
      expect(read?.itinerary[0]?.stops.map((s) => s.name)).toEqual(["B", "A", "C"]);
      expect(read?.itinerary[0]?.stops[1]?.tip).toBeNull();
      expect(read?.itinerary[0]?.stops[1]?.travelToNext).toBeNull();
      expect(read?.itinerary[0]?.stops[0]?.travelToNext?.note).toBe(
        "Sube por la calle de los faroles.",
      );
      expect(read?.itinerary[0]?.stops[2]?.travelToNext?.note).toBeNull();
      expect(read?.itinerary[0]?.excursion).toEqual({
        destination: "Sintra",
        mode: "tren",
        minutesOneWay: 40,
        why: "Palacios entre bosques.",
      });
      expect(read?.itinerary[1]?.excursion).toBeNull();
    });

    it("encuentra un plan por su slug", async () => {
      const repo = await make();
      const { plan, versions } = buildPlan({ title: "A", city: "Lisboa", slug: "lisboa-slug" });
      await repo.insert(plan, versions);
      expect(await repo.findBySlug("lisboa-slug")).toEqual(plan);
      expect(await repo.findBySlug("no-existe")).toBeNull();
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
      const hidden = {
        ...plan,
        status: "hidden" as const,
        uses: 3,
        featured: true,
        hiddenAt: new Date("2026-11-03T10:00:00.000Z"),
      };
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

    describe("borradores", () => {
      const draftPlan = (spec: Parameters<typeof buildPlan>[0]) => {
        const { plan } = buildPlan({ ...spec, status: "draft", publishedVersion: null });
        return plan;
      };

      it("guarda un plan solo con su borrador y lo lee entero; sin versión hasta enviarla", async () => {
        const repo = await make();
        const plan = draftPlan({ title: "B", city: "Lisboa" });
        const draft = buildDraft(plan.id, {
          selection: [
            {
              stopId: plan.id,
              source: { kind: "trip", mediaId: plan.id },
              position: 2,
              people: "permission",
            },
          ],
          peopleConfirmed: true,
        });
        await repo.insertDraftPlan(plan, draft);
        expect(await repo.findById(plan.id)).toEqual(plan);
        expect(await repo.getDraft(plan.id, 1)).toEqual(draft);
        expect(await repo.getDraft(plan.id, 2)).toBeNull();
        expect(await repo.getVersion(plan.id, 1)).toBeNull();
      });

      it("saveDraft reemplaza el borrador de esa versión", async () => {
        const repo = await make();
        const plan = draftPlan({ title: "B", city: "Lisboa" });
        const draft = buildDraft(plan.id);
        await repo.insertDraftPlan(plan, draft);
        const edited = { ...draft, step: 4, details: { ...draft.details, title: "Otro título" } };
        await repo.saveDraft(edited);
        expect(await repo.getDraft(plan.id, 1)).toEqual(edited);
        const second = buildDraft(plan.id, { version: 2 });
        await repo.saveDraft(second);
        expect(await repo.getDraft(plan.id, 2)).toEqual(second);
        expect(await repo.getDraft(plan.id, 1)).toEqual(edited);
      });

      it("findBySourceTrip da el plan de profile de ese viaje y el viaje solo da un borrador", async () => {
        const repo = await make();
        const trip = "00000000-0000-7000-8d05-cccccccccccc";
        const author = "00000000-0000-7000-8d05-dddddddddddd";
        const spec = {
          title: "B",
          city: "Lisboa",
          authorKind: "profile" as const,
          authorProfileId: author,
          sourceTripId: trip,
        };
        const one = draftPlan(spec);
        const two = draftPlan(spec);
        expect(await repo.findBySourceTrip(trip)).toBeNull();
        await repo.insertDraftPlan(one, buildDraft(one.id));
        expect(await repo.findBySourceTrip(trip)).toEqual(one);
        await expect(repo.insertDraftPlan(two, buildDraft(two.id))).rejects.toThrow();
        expect(await repo.findById(two.id)).toBeNull();
        expect(await repo.getDraft(two.id, 1)).toBeNull();
      });

      it("putVersion crea la versión con sus días y paradas y la reemplaza al repetir", async () => {
        const repo = await make();
        const { plan, versions } = buildPlan({ title: "P", city: "Lisboa", status: "draft" });
        await repo.insertDraftPlan({ ...plan, publishedVersion: null }, buildDraft(plan.id));
        const base = versions[0] as (typeof versions)[0];
        const first = { ...base, state: "in_review" as const, publishedAt: null };
        await repo.putVersion(first);
        expect(await repo.getVersion(plan.id, 1)).toEqual(first);
        const second = {
          ...first,
          title: "Reenviada",
          state: "rejected" as const,
          itinerary: first.itinerary.slice(0, 1),
        };
        await repo.putVersion(second);
        const read = await repo.getVersion(plan.id, 1);
        expect(read).toEqual(second);
        expect(read?.itinerary).toHaveLength(1);
      });

      it("deletePlan borra el plan, sus versiones y su borrador y nada más", async () => {
        const repo = await make();
        const kept = buildPlan({ title: "Se queda", city: "Roma" });
        await repo.insert(kept.plan, kept.versions);
        const { plan, versions } = buildPlan({ title: "Se va", city: "Lisboa" });
        await repo.insert(plan, versions);
        await repo.saveDraft(buildDraft(plan.id, { version: 2 }));
        await repo.deletePlan(plan.id);
        expect(await repo.findById(plan.id)).toBeNull();
        expect(await repo.getVersion(plan.id, 1)).toBeNull();
        expect(await repo.getDraft(plan.id, 2)).toBeNull();
        expect(await repo.findById(kept.plan.id)).toEqual(kept.plan);
        expect(await repo.getVersion(kept.plan.id, 1)).toEqual(kept.versions[0]);
        await repo.deletePlan(plan.id);
      });

      it("lista los planes de una persona, las versiones en revisión y guarda decisiones", async () => {
        const repo = await make();
        const profile = nextTestId();
        const mine = buildPlan({
          title: "Mío",
          city: "Lisboa",
          authorKind: "profile",
          authorProfileId: profile,
          status: "in_review",
        });
        const other = buildPlan({
          title: "Ajeno",
          city: "Roma",
          authorKind: "profile",
          authorProfileId: nextTestId(),
        });
        await repo.insert(mine.plan, mine.versions);
        await repo.insert(other.plan, other.versions);
        expect((await repo.listByAuthor(profile)).map((p) => p.id)).toEqual([mine.plan.id]);
        expect(await repo.listInReview()).toContainEqual({ planId: mine.plan.id, version: 1 });
        expect(await repo.listInReview()).not.toContainEqual({ planId: other.plan.id, version: 1 });

        const review = {
          id: nextTestId(),
          planId: mine.plan.id,
          version: 1,
          decision: "rejected" as const,
          reasons: [{ reason: "missing_prices", stopIds: [nextTestId()] }],
          note: "Faltan precios",
          reviewerProfileId: nextTestId(),
          createdAt: new Date("2026-12-24T10:00:00.000Z"),
        };
        await repo.addReview(review);
        const later = {
          ...review,
          id: nextTestId(),
          decision: "approved" as const,
          reasons: [],
          note: null,
          createdAt: new Date("2026-12-25T10:00:00.000Z"),
        };
        await repo.addReview(later);
        expect(await repo.latestReview(mine.plan.id, 1)).toEqual(later);
        expect(await repo.latestReview(mine.plan.id, 2)).toBeNull();
      });

      it("recordUse suma un uso por viaje y solo una vez", async () => {
        const repo = await make();
        const { plan, versions } = buildPlan({ title: "U", city: "Lisboa" });
        await repo.insert(plan, versions);
        const trip = nextTestId();
        expect(await repo.recordUse(plan.id, trip)).toBe(true);
        expect(await repo.recordUse(plan.id, trip)).toBe(false);
        expect(await repo.recordUse(plan.id, nextTestId())).toBe(true);
        expect((await repo.findById(plan.id))?.uses).toBe(2);
      });

      it("deleteTripUses borra los usos de ese viaje y no baja uses", async () => {
        const repo = await make();
        const { plan, versions } = buildPlan({ title: "Usos", city: "Lisboa" });
        await repo.insert(plan, versions);
        const gone = nextTestId();
        const kept = nextTestId();
        await repo.recordUse(plan.id, gone);
        await repo.recordUse(plan.id, kept);
        await repo.deleteTripUses(gone);
        expect((await repo.findById(plan.id))?.uses).toBe(2);
        // La fila del viaje borrado ya no está (volver a apuntarla cuenta); la del otro, sí.
        expect(await repo.recordUse(plan.id, kept)).toBe(false);
        expect(await repo.recordUse(plan.id, gone)).toBe(true);
      });

      it("listPlansUsedInTrip da los planes que usó un viaje", async () => {
        const repo = await make();
        const a = buildPlan({ title: "A", city: "Lisboa" });
        const b = buildPlan({ title: "B", city: "Oporto" });
        await repo.insert(a.plan, a.versions);
        await repo.insert(b.plan, b.versions);
        const trip = nextTestId();
        await repo.recordUse(a.plan.id, trip);
        await repo.recordUse(b.plan.id, trip);
        await repo.recordUse(a.plan.id, nextTestId());
        expect((await repo.listPlansUsedInTrip(trip)).sort()).toEqual(
          [a.plan.id, b.plan.id].sort(),
        );
        expect(await repo.listPlansUsedInTrip(nextTestId())).toEqual([]);
      });

      it("claimUseRequest reserva la clave una vez, guarda la respuesta y la suelta", async () => {
        const repo = await make();
        const profile = nextTestId();
        const key = nextTestId();
        const now = new Date("2026-12-29T12:00:00Z");
        const before = new Date("2026-12-28T12:00:00Z");
        const claim = () => repo.claimUseRequest(profile, key, now, before, before);
        expect(await claim()).toEqual({ state: "claimed" });
        expect(await claim()).toEqual({ state: "pending" });
        await repo.saveUseResponse(profile, key, { tripId: "t1" });
        expect(await claim()).toEqual({ state: "done", response: { tripId: "t1" } });
        // Otra cuenta, misma clave: es otra reserva.
        expect(await repo.claimUseRequest(nextTestId(), key, now, before, before)).toEqual({
          state: "claimed",
        });
        // Caducada (creada antes del corte), se vuelve a reservar sin la respuesta vieja.
        const later = new Date("2026-12-31T12:00:00Z");
        expect(
          await repo.claimUseRequest(profile, key, later, new Date("2026-12-30T12:00:00Z"), now),
        ).toEqual({ state: "claimed" });
        expect(
          await repo.claimUseRequest(profile, key, later, new Date("2026-12-30T12:00:00Z"), now),
        ).toEqual({ state: "pending" });
        await repo.releaseUseRequest(profile, key);
        expect(await claim()).toEqual({ state: "claimed" });
        await repo.deleteUseRequests(profile);
        expect(await claim()).toEqual({ state: "claimed" });
      });

      it("claimUseRequest da por abandonada una clave sin respuesta creada antes del corte, no una atendida", async () => {
        const repo = await make();
        const profile = nextTestId();
        const key = nextTestId();
        const day = new Date("2026-12-28T00:00:00Z");
        const at = new Date("2026-12-29T12:00:00Z");
        expect(await repo.claimUseRequest(profile, key, at, day, at)).toEqual({ state: "claimed" });
        // Dos minutos y un poco después, sin respuesta: se vuelve a reservar.
        const late = new Date(at.getTime() + 2 * 60 * 1000 + 1);
        const cut = new Date(late.getTime() - 2 * 60 * 1000);
        expect(await repo.claimUseRequest(profile, key, at, day, at)).toEqual({ state: "pending" });
        expect(await repo.claimUseRequest(profile, key, late, day, cut)).toEqual({
          state: "claimed",
        });
        // Con respuesta guardada, el corte de abandono no la toca.
        await repo.saveUseResponse(profile, key, { tripId: "t1" });
        const later = new Date(late.getTime() + 10 * 60 * 1000);
        expect(await repo.claimUseRequest(profile, key, later, day, later)).toEqual({
          state: "done",
          response: { tripId: "t1" },
        });
      });

      it("claimUseRequest borra hasta 100 claves caducadas de cualquiera al reservar", async () => {
        const repo = await make();
        const old = new Date("2026-12-01T12:00:00Z");
        const veryOld = new Date("2026-11-01T00:00:00Z");
        const stale = Array.from({ length: 101 }, () => ({
          profile: nextTestId(),
          key: nextTestId(),
        }));
        for (const s of stale) await repo.claimUseRequest(s.profile, s.key, old, veryOld, veryOld);
        const now = new Date("2026-12-29T12:00:00Z");
        const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        await repo.claimUseRequest(nextTestId(), nextTestId(), now, dayAgo, dayAgo);
        // Con un corte anterior a su creación, una clave que sigue en la tabla está «pending».
        let left = 0;
        for (const s of stale) {
          const claim = await repo.claimUseRequest(s.profile, s.key, now, veryOld, veryOld);
          if (claim.state === "pending") left += 1;
        }
        expect(left).toBe(1);
      });

      it("guarda y quita perfiles revisores", async () => {
        const repo = await make();
        const profile = nextTestId();
        expect(await repo.isReviewer(profile)).toBe(false);
        await repo.addReviewer(profile);
        await repo.addReviewer(profile);
        expect(await repo.isReviewer(profile)).toBe(true);
        await repo.deleteReviewer(profile);
        expect(await repo.isReviewer(profile)).toBe(false);
      });

      it("guarda la insignia, la retirada, la petición de insignia y la decisión de la revisión", async () => {
        const repo = await make();
        const { plan, versions } = buildPlan({ title: "Insignia", city: "Lisboa" });
        const v1 = versions[0];
        if (!v1) throw new Error("sin versión");
        await repo.insert(plan, [{ ...v1, badgeRequested: true }]);
        expect((await repo.getVersion(plan.id, 1))?.badgeRequested).toBe(true);
        // Sin pedirla, la versión es igual que antes de guardarla.
        await repo.putVersion(v1);
        expect(await repo.getVersion(plan.id, 1)).toEqual(v1);

        const at = new Date("2026-12-30T10:00:00.000Z");
        const reviewer = nextTestId();
        const decided = {
          ...plan,
          status: "removed" as const,
          verified: true,
          verifiedBy: reviewer,
          verifiedAt: at,
          removedAt: at,
          removedReason: "offensive",
        };
        await repo.update(decided);
        expect(await repo.findById(plan.id)).toEqual(decided);
        // Quitarlas deja el plan como antes de guardarlas.
        await repo.update(plan);
        expect(await repo.findById(plan.id)).toEqual(plan);

        const draft = buildDraft(plan.id, { version: 2, badgeRequested: true });
        await repo.saveDraft(draft);
        expect(await repo.getDraft(plan.id, 2)).toEqual(draft);
        const plain = buildDraft(plan.id, { version: 3 });
        await repo.saveDraft(plain);
        expect(await repo.getDraft(plan.id, 3)).toEqual(plain);

        const review = {
          id: nextTestId(),
          planId: plan.id,
          version: 1,
          decision: "approved" as const,
          reasons: [],
          note: null,
          reviewerProfileId: reviewer,
          createdAt: at,
          badgeDecision: "denied" as const,
          badgeReason: "Pocas fotos",
        };
        await repo.addReview(review);
        expect(await repo.latestReview(plan.id, 1)).toEqual(review);
      });

      it("setRating guarda la copia de la nota sin que update la pise; false si no existe", async () => {
        const repo = await make();
        const { plan, versions } = buildPlan({ title: "Nota", city: "Lisboa" });
        await repo.insert(plan, versions);
        expect(await repo.setRating(plan.id, 4.67, 3, AT(1))).toBe(true);
        expect(await repo.findById(plan.id)).toEqual({ ...plan, ratingAvg: 4.67, ratingCount: 3 });
        // Un update con el plan leído antes no pisa la nota.
        await repo.update({ ...plan, featured: true });
        expect(await repo.findById(plan.id)).toMatchObject({ ratingAvg: 4.67, ratingCount: 3 });
        expect((await repo.listSummaries([plan.id]))[0]?.plan).toMatchObject({ ratingCount: 3 });
        expect(await repo.setRating(plan.id, null, 0, AT(2))).toBe(true);
        expect(await repo.findById(plan.id)).toEqual({ ...plan, featured: true });
        expect(await repo.setRating(nextTestId(), 5, 1, AT(3))).toBe(false);
      });

      it("setRating no deja que una nota más vieja pise la última; a la misma hora, sí", async () => {
        const repo = await make();
        const { plan, versions } = buildPlan({ title: "Nota en desorden", city: "Lisboa" });
        await repo.insert(plan, versions);
        expect(await repo.setRating(plan.id, 4, 2, AT(5))).toBe(true);
        // La de antes llega tarde (dos reseñas a la vez): se ignora.
        expect(await repo.setRating(plan.id, 5, 1, AT(4))).toBe(false);
        expect(await repo.findById(plan.id)).toMatchObject({ ratingAvg: 4, ratingCount: 2 });
        expect(await repo.setRating(plan.id, 3, 3, AT(5))).toBe(true);
        expect(await repo.findById(plan.id)).toMatchObject({ ratingAvg: 3, ratingCount: 3 });
      });

      it("bloquea fotos del viaje por plan, sin repetir, y deletePlan las olvida", async () => {
        const repo = await make();
        const { plan, versions } = buildPlan({ title: "Bloqueo", city: "Lisboa" });
        const other = buildPlan({ title: "Otro", city: "Lisboa" });
        await repo.insert(plan, versions);
        await repo.insert(other.plan, other.versions);
        const [x, y] = [nextTestId(), nextTestId()];
        await repo.blockMedia(plan.id, [x, y]);
        await repo.blockMedia(plan.id, [x]);
        await repo.blockMedia(plan.id, []);
        expect([...(await repo.listBlockedMedia(plan.id))].sort()).toEqual([x, y].sort());
        expect(await repo.listBlockedMedia(other.plan.id)).toEqual([]);
        await repo.deletePlan(plan.id);
        expect(await repo.listBlockedMedia(plan.id)).toEqual([]);
      });

      it("withTransaction lo confirma entero o no deja nada", async () => {
        const repo = await make();
        const plan = draftPlan({ title: "T", city: "Lisboa" });
        await repo.insertDraftPlan(plan, buildDraft(plan.id));
        const base = buildPlan({ title: "T", city: "Lisboa", id: plan.id }).versions[0];
        if (!base) throw new Error("sin versión");
        await repo.withTransaction(async (tx) => {
          await tx.putVersion({ ...base, state: "in_review" });
          await tx.update({ ...plan, status: "in_review" });
        });
        expect((await repo.findById(plan.id))?.status).toBe("in_review");
        expect((await repo.getVersion(plan.id, 1))?.state).toBe("in_review");

        await expect(
          repo.withTransaction(async (tx) => {
            await tx.update({ ...plan, status: "rejected" });
            await tx.putVersion({ ...base, title: "Cambiado", state: "rejected" });
            throw new Error("falla");
          }),
        ).rejects.toThrow("falla");
        expect((await repo.findById(plan.id))?.status).toBe("in_review");
        expect((await repo.getVersion(plan.id, 1))?.title).toBe(base.title);
      });
    });
  });
}
