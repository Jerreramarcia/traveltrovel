import { afterEach, describe, expect, it } from "vitest";
import type { Review, ReviewMediaRow } from "../domain/review.js";
import type { ReviewRepository } from "./review-repository.js";

type Subject = { repo: ReviewRepository; cleanup(): Promise<void> };

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_ID_PREFIX = "00000000-0000-7000-8d06-";

let counter = 0;
const nextId = () => `${TEST_ID_PREFIX}${String(++counter).padStart(12, "0")}`;
const at = (n: number) => new Date(Date.UTC(2027, 9, 20, 12, 0, n));

const review = (overrides: Partial<Review> = {}): Review => ({
  id: nextId(),
  planId: nextId(),
  authorProfileId: nextId(),
  tripId: nextId(),
  tripStartDate: "2027-10-14",
  tripEndDate: "2027-10-17",
  tripTimeZone: "Asia/Tokyo",
  planVersion: 1,
  stars: 4,
  tags: ["exact_times", "well_chosen"],
  text: "Muy bien",
  status: "visible",
  deletedByAuthor: false,
  createdAt: at(0),
  editedAt: null,
  ...overrides,
});

const media = (overrides: Partial<ReviewMediaRow> = {}): ReviewMediaRow => {
  const id = nextId();
  return {
    id,
    reviewId: null,
    uploaderProfileId: nextId(),
    people: "none",
    mainKey: `reviews/pending/${id}/main.jpg`,
    previewKey: `reviews/pending/${id}/preview.jpg`,
    width: 1200,
    height: 800,
    position: 0,
    sourceMediaId: null,
    createdAt: at(0),
    ...overrides,
  };
};

export function describeReviewRepositoryContract(name: string, make: () => Promise<Subject>) {
  describe(`ReviewRepository (${name})`, () => {
    let subject: Subject | undefined;
    const repo = async () => {
      subject = await make();
      return subject.repo;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    it("inserts and finds a review by id and by author", async () => {
      const r = await repo();
      const one = review();
      expect(await r.insert(one)).toBe(true);
      expect(await r.findById(one.id)).toEqual(one);
      expect(await r.findByAuthor(one.planId, one.authorProfileId)).toEqual(one);
      expect(await r.findByAuthor(one.planId, nextId())).toBeNull();
      expect(await r.findById(nextId())).toBeNull();
    });

    it("one review per person and plan: a second insert returns false", async () => {
      const r = await repo();
      const one = review();
      await r.insert(one);
      expect(
        await r.insert(review({ planId: one.planId, authorProfileId: one.authorProfileId })),
      ).toBe(false);
      // A la vez: solo entra una.
      const planId = nextId();
      const author = nextId();
      const results = await Promise.all([
        r.insert(review({ planId, authorProfileId: author })),
        r.insert(review({ planId, authorProfileId: author })),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it("update writes every field as given, the status too (moderation)", async () => {
      const r = await repo();
      const one = review();
      await r.insert(one);
      const edited = {
        ...one,
        stars: 2,
        tags: [],
        text: null,
        status: "hidden" as const,
        deletedByAuthor: true,
        editedAt: at(5),
      };
      await r.update(edited);
      expect(await r.findById(one.id)).toEqual(edited);
    });

    it("lists visible reviews newest first, by id on ties, with a cursor, photos and hidden authors", async () => {
      const r = await repo();
      const planId = nextId();
      const a = review({ planId, createdAt: at(1) });
      const b = review({ planId, createdAt: at(2) });
      const c = review({ planId, createdAt: at(2) });
      const hidden = review({ planId, createdAt: at(3), status: "hidden" });
      const other = review({ createdAt: at(4) });
      for (const x of [a, b, c, hidden, other]) await r.insert(x);
      await r.insertMedia([media({ reviewId: a.id })]);
      const [first, second] = [b, c].sort((x, y) => y.id.localeCompare(x.id)) as [Review, Review];
      const base = { withPhotos: false, excludeAuthors: [], after: null };
      expect(await r.listVisible(planId, { ...base, limit: 10 })).toEqual([first, second, a]);
      const page = await r.listVisible(planId, { ...base, limit: 1 });
      expect(page).toEqual([first]);
      expect(
        await r.listVisible(planId, {
          ...base,
          limit: 10,
          after: { createdAt: first.createdAt, id: first.id },
        }),
      ).toEqual([second, a]);
      expect(await r.listVisible(planId, { ...base, limit: 10, withPhotos: true })).toEqual([a]);
      expect(
        await r.listVisible(planId, { ...base, limit: 10, excludeAuthors: [b.authorProfileId] }),
      ).toEqual([c, a]);
    });

    it("counts the visible stars", async () => {
      const r = await repo();
      const planId = nextId();
      await r.insert(review({ planId, stars: 5, createdAt: at(1) }));
      await r.insert(review({ planId, stars: 5, createdAt: at(2) }));
      await r.insert(review({ planId, stars: 3, createdAt: at(3) }));
      await r.insert(review({ planId, stars: 1, status: "hidden", createdAt: at(4) }));
      expect(await r.histogram(planId)).toEqual({ 1: 0, 2: 0, 3: 1, 4: 0, 5: 2 });
      expect(await r.histogram(nextId())).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
    });

    it("logs every creation, even of reviews that were deleted later", async () => {
      const r = await repo();
      const author = nextId();
      const planId = nextId();
      const first = review({ planId, authorProfileId: author, createdAt: at(1) });
      await r.insert(first);
      await r.logCreation(author, planId, at(1));
      await r.deleteVisible(first.id);
      await r.logCreation(author, planId, at(10));
      await r.logCreation(author, nextId(), at(20));
      expect(await r.countCreationsSince(author, at(0))).toBe(3);
      expect(await r.countCreationsSince(author, at(5))).toBe(2);
      expect(await r.countCreationsSince(nextId(), at(0))).toBe(0);
      expect(await r.hasCreated(author, planId)).toBe(true);
      expect(await r.hasCreated(author, nextId())).toBe(false);
      expect(await r.hasCreated(nextId(), planId)).toBe(false);
    });

    it("editing only touches a visible review: one hidden in between stays hidden", async () => {
      const r = await repo();
      const one = review();
      await r.insert(one);
      const changes = { stars: 1, tags: [], text: "Otra", editedAt: at(9) };
      expect(await r.editVisible(one.id, changes)).toBe(true);
      expect(await r.findById(one.id)).toEqual({ ...one, ...changes });
      // La moderación la oculta entre la lectura y la escritura de quien la edita.
      await r.update({ ...one, ...changes, status: "hidden" });
      expect(await r.editVisible(one.id, { ...changes, stars: 5 })).toBe(false);
      expect(await r.findById(one.id)).toMatchObject({ status: "hidden", stars: 1 });
      expect(await r.editVisible(nextId(), changes)).toBe(false);
    });

    it("deleting only removes a visible review; a hidden one is emptied by its author and stays", async () => {
      const r = await repo();
      const kept = review();
      await r.insert(kept);
      const photo = media({ reviewId: kept.id });
      await r.insertMedia([photo]);
      expect(await r.deleteVisible(kept.id)).toBe(true);
      expect(await r.findById(kept.id)).toBeNull();
      expect(await r.findMedia(photo.id)).toBeNull();
      expect(await r.deleteVisible(kept.id)).toBe(false);
      // Solo vacía una oculta: una visible (la desocultaron entre medias) no se toca.
      const visible = review();
      await r.insert(visible);
      await r.emptyByAuthor(visible.id);
      expect(await r.findById(visible.id)).toEqual(visible);
      const hidden = review({ status: "hidden" });
      await r.insert(hidden);
      expect(await r.deleteVisible(hidden.id)).toBe(false);
      await r.emptyByAuthor(hidden.id);
      expect(await r.findById(hidden.id)).toEqual({
        ...hidden,
        tags: [],
        text: null,
        deletedByAuthor: true,
      });
    });

    it("lockPlan can be taken inside a transaction", async () => {
      const r = await repo();
      const planId = nextId();
      await r.withTransaction(async (tx) => {
        await tx.lockPlan(planId);
        await tx.lockPlan(planId);
        await tx.insert(review({ planId }));
      });
      expect((await r.histogram(planId))[4]).toBe(1);
    });

    it("keeps pending uploads, attaches, places and deletes media", async () => {
      const r = await repo();
      const uploader = nextId();
      const old = media({ uploaderProfileId: uploader, createdAt: at(0) });
      const fresh = media({ uploaderProfileId: uploader, createdAt: at(30) });
      await r.insertMedia([old, fresh]);
      await expect(r.insertMedia([media({ id: old.id })])).rejects.toThrow();
      expect(await r.listPendingBefore(uploader, at(10))).toEqual([old]);

      const one = review();
      await r.insert(one);
      const keys = {
        mainKey: `reviews/${one.id}/${fresh.id}/main.jpg`,
        previewKey: `reviews/${one.id}/${fresh.id}/preview.jpg`,
      };
      expect(await r.attachMedia(fresh.id, one.id, 1, keys)).toBe(true);
      // Ya adjuntada (otra petición se la llevó): no se mueve.
      expect(await r.attachMedia(fresh.id, review().id, 0, keys)).toBe(false);
      const copied = media({ reviewId: one.id, position: 0 });
      await r.insertMedia([copied]);
      expect(await r.listMedia([one.id])).toEqual([
        copied,
        { ...fresh, reviewId: one.id, position: 1, ...keys },
      ]);
      expect(await r.listPendingBefore(uploader, at(60))).toEqual([old]);
      await r.placeMedia([
        { id: copied.id, position: 1 },
        { id: fresh.id, position: 0 },
      ]);
      expect((await r.listMedia([one.id])).map((m) => m.id)).toEqual([fresh.id, copied.id]);
      await r.deleteMedia([copied.id, nextId()]);
      expect((await r.listMedia([one.id])).map((m) => m.id)).toEqual([fresh.id]);
      expect(await r.listMedia([])).toEqual([]);
    });

    it("hides and unhides creators, idempotently, newest first", async () => {
      const r = await repo();
      const me = nextId();
      const zoe = nextId();
      const leo = nextId();
      await r.hideCreator(me, zoe, at(1));
      await r.hideCreator(me, zoe, at(2));
      await r.hideCreator(me, leo, at(3));
      expect(await r.listHiddenCreators(me)).toEqual([
        { profileId: leo, createdAt: at(3) },
        { profileId: zoe, createdAt: at(1) },
      ]);
      await r.unhideCreator(me, leo);
      await r.unhideCreator(me, leo);
      expect(await r.listHiddenCreators(me)).toEqual([{ profileId: zoe, createdAt: at(1) }]);
      expect(await r.listHiddenCreators(zoe)).toEqual([]);
    });

    it("claims a «¿Qué tal fue?» once per trip, plan and person, and lists who was asked", async () => {
      const r = await repo();
      const tripId = nextId();
      const planId = nextId();
      const ana = nextId();
      const tom = nextId();
      const prompt = { tripId, planId, profileId: ana, sentAt: at(1) };
      expect(await r.claimReviewPrompt(prompt)).toBe(true);
      expect(await r.claimReviewPrompt({ ...prompt, sentAt: at(2) })).toBe(false);
      expect(await r.claimReviewPrompt({ ...prompt, profileId: tom })).toBe(true);
      // Otro viaje con el mismo plan es otro aviso.
      expect(await r.claimReviewPrompt({ ...prompt, tripId: nextId() })).toBe(true);
      expect((await r.listPrompted(tripId, planId)).sort()).toEqual([ana, tom].sort());
      expect(await r.listPrompted(tripId, nextId())).toEqual([]);
    });

    it("deleteAny removes a review whatever its status, with its media, and returns it", async () => {
      const r = await repo();
      const hidden = review({ status: "hidden" });
      const visible = review();
      await r.insert(hidden);
      await r.insert(visible);
      const photo = media({ reviewId: hidden.id });
      await r.insertMedia([photo]);
      expect(await r.deleteAny(hidden.id)).toEqual(hidden);
      expect(await r.findById(hidden.id)).toBeNull();
      expect(await r.findMedia(photo.id)).toBeNull();
      expect(await r.deleteAny(visible.id)).toEqual(visible);
      expect(await r.deleteAny(visible.id)).toBeNull();
    });

    it("lists every review of a person, hidden too, newest first", async () => {
      const r = await repo();
      const ana = nextId();
      const old = review({ authorProfileId: ana, createdAt: at(1) });
      const hidden = review({ authorProfileId: ana, status: "hidden", createdAt: at(5) });
      await r.insert(old);
      await r.insert(hidden);
      await r.insert(review());
      expect(await r.listByAuthor(ana)).toEqual([hidden, old]);
      expect(await r.listByAuthor(nextId())).toEqual([]);
    });

    it("deletePlan removes the plan's reviews with their media and its prompts, and returns their ids", async () => {
      const r = await repo();
      const planId = nextId();
      const one = review({ planId });
      const two = review({ planId, status: "hidden" });
      const other = review();
      for (const x of [one, two, other]) await r.insert(x);
      const photo = media({ reviewId: one.id });
      const kept = media({ reviewId: other.id });
      await r.insertMedia([photo, kept]);
      const tripId = nextId();
      await r.claimReviewPrompt({ tripId, planId, profileId: nextId(), sentAt: at(1) });
      await r.claimReviewPrompt({
        tripId,
        planId: other.planId,
        profileId: nextId(),
        sentAt: at(1),
      });
      expect((await r.deletePlan(planId)).sort()).toEqual([one.id, two.id].sort());
      expect(await r.findById(one.id)).toBeNull();
      expect(await r.findById(two.id)).toBeNull();
      expect(await r.findMedia(photo.id)).toBeNull();
      expect(await r.listPrompted(tripId, planId)).toEqual([]);
      expect(await r.findById(other.id)).toEqual(other);
      expect(await r.findMedia(kept.id)).toEqual(kept);
      expect(await r.listPrompted(tripId, other.planId)).toHaveLength(1);
      expect(await r.deletePlan(planId)).toEqual([]);
    });

    it("removeMediaBySource deletes the copies of those album photos from any review and says which ones", async () => {
      const r = await repo();
      const [mine, theirs] = [review(), review()];
      for (const x of [mine, theirs]) await r.insert(x);
      const [tomPhoto, anaPhoto] = [nextId(), nextId()];
      const inMine = media({ reviewId: mine.id, sourceMediaId: tomPhoto });
      const inTheirs = media({ reviewId: theirs.id, sourceMediaId: tomPhoto, position: 1 });
      const keptCopy = media({ reviewId: theirs.id, sourceMediaId: anaPhoto });
      const keptUpload = media({ reviewId: theirs.id, position: 2 });
      await r.insertMedia([inMine, inTheirs, keptCopy, keptUpload]);
      expect(await r.findMedia(inTheirs.id)).toEqual(inTheirs);
      const removed = await r.removeMediaBySource([tomPhoto, nextId()]);
      expect(removed.sort((a, b) => a.id.localeCompare(b.id))).toEqual(
        [
          { id: inMine.id, reviewId: mine.id },
          { id: inTheirs.id, reviewId: theirs.id },
        ].sort((a, b) => a.id.localeCompare(b.id)),
      );
      expect(await r.findMedia(inMine.id)).toBeNull();
      expect(await r.findMedia(inTheirs.id)).toBeNull();
      expect((await r.listMedia([theirs.id])).map((m) => m.id).sort()).toEqual(
        [keptCopy.id, keptUpload.id].sort(),
      );
      expect(await r.findById(theirs.id)).toEqual(theirs);
      expect(await r.removeMediaBySource([tomPhoto])).toEqual([]);
      expect(await r.removeMediaBySource([])).toEqual([]);
    });

    it("forgetProfile deletes its creations, prompts, pending uploads and hidden creators both ways", async () => {
      const r = await repo();
      const ana = nextId();
      const zoe = nextId();
      const leo = nextId();
      const planId = nextId();
      await r.logCreation(ana, planId, at(1));
      await r.logCreation(zoe, planId, at(1));
      const tripId = nextId();
      await r.claimReviewPrompt({ tripId, planId, profileId: ana, sentAt: at(1) });
      await r.claimReviewPrompt({ tripId, planId, profileId: zoe, sentAt: at(1) });
      const pending = media({ uploaderProfileId: ana });
      const others = media({ uploaderProfileId: zoe });
      await r.insertMedia([pending, others]);
      await r.hideCreator(ana, zoe, at(1));
      await r.hideCreator(zoe, ana, at(1));
      await r.hideCreator(zoe, leo, at(2));
      await r.forgetProfile(ana);
      expect(await r.hasCreated(ana, planId)).toBe(false);
      expect(await r.hasCreated(zoe, planId)).toBe(true);
      expect(await r.listPrompted(tripId, planId)).toEqual([zoe]);
      expect(await r.findMedia(pending.id)).toBeNull();
      expect(await r.findMedia(others.id)).toEqual(others);
      expect(await r.listHiddenCreators(ana)).toEqual([]);
      expect(await r.listHiddenCreators(zoe)).toEqual([{ profileId: leo, createdAt: at(2) }]);
    });

    it("withTransaction commits when fn ends and undoes everything when it throws", async () => {
      const r = await repo();
      const kept = review();
      await r.withTransaction((tx) => tx.insert(kept));
      expect(await r.findById(kept.id)).toEqual(kept);
      const lost = review();
      await expect(
        r.withTransaction(async (tx) => {
          await tx.insert(lost);
          await tx.insertMedia([media({ reviewId: lost.id })]);
          throw new Error("falla");
        }),
      ).rejects.toThrow("falla");
      expect(await r.findById(lost.id)).toBeNull();
    });
  });
}
