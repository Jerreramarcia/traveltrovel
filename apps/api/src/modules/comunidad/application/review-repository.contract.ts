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

    it("updates the editable fields and deletes a review with its media rows", async () => {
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
      const photo = media({ reviewId: one.id });
      await r.insertMedia([photo]);
      await r.delete(one.id);
      expect(await r.findById(one.id)).toBeNull();
      expect(await r.findMedia(photo.id)).toBeNull();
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

    it("counts the visible stars and the reviews someone created since a date", async () => {
      const r = await repo();
      const planId = nextId();
      const author = nextId();
      await r.insert(review({ planId, stars: 5, authorProfileId: author, createdAt: at(1) }));
      await r.insert(review({ planId, stars: 5, createdAt: at(2) }));
      await r.insert(review({ planId, stars: 3, createdAt: at(3) }));
      await r.insert(review({ planId, stars: 1, status: "hidden", createdAt: at(4) }));
      await r.insert(review({ stars: 2, authorProfileId: author, createdAt: at(10) }));
      expect(await r.histogram(planId)).toEqual({ 1: 0, 2: 0, 3: 1, 4: 0, 5: 2 });
      expect(await r.histogram(nextId())).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
      expect(await r.countCreatedSince(author, at(0))).toBe(2);
      expect(await r.countCreatedSince(author, at(5))).toBe(1);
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
      await r.attachMedia(fresh.id, one.id, 1, keys);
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
