import {
  REVIEW_MAX_MEDIA,
  REVIEW_TAGS,
  REVIEW_TEXT_MAX,
  type CreateReviewInput,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import {
  ANA,
  HIDDEN_PLAN,
  LEO,
  NOW,
  PHOTO,
  PHOTO_2,
  PLAN,
  TOM,
  TRIP,
  TRIP_2,
  ZOE,
  setupComunidad,
  tokyoTrip,
} from "../testing/setup.js";
import { MAX_REVIEW_MEDIA, MAX_REVIEW_TEXT, REVIEW_TAG_VALUES } from "../domain/review.js";
import { hideCreator } from "./hidden-creators.js";
import type { ReviewRepository } from "./review-repository.js";
import {
  REVIEWS_PER_DAY,
  createReview,
  deleteReview,
  listReviews,
  serveReviewMedia,
  updateReview,
  uploadReviewPhoto,
} from "./review-use-cases.js";

const input = (overrides: Partial<CreateReviewInput> = {}): CreateReviewInput => ({
  tripId: TRIP,
  stars: 4,
  tags: ["exact_times"],
  text: "Muy bien elegido",
  media: [],
  ...overrides,
});

const photoFiles = () => ({ image: new ArrayBuffer(3), thumb: new ArrayBuffer(3) });
const upload = (id: string) => ({
  id,
  width: 800,
  height: 600,
  people: "blurred" as const,
  files: () => Promise.resolve(photoFiles()),
});
const UPLOAD = "60000000-0000-4000-8000-000000000001";

describe("the domain rules", () => {
  it("use the same tags and caps as the contracts", () => {
    expect(REVIEW_TAG_VALUES).toEqual(REVIEW_TAGS);
    expect(MAX_REVIEW_MEDIA).toBe(REVIEW_MAX_MEDIA);
    expect(MAX_REVIEW_TEXT).toBe(REVIEW_TEXT_MAX);
  });
});

describe("createReview", () => {
  it("keeps the trip copy and the plan version, and publishes ReviewCreated and the rating", async () => {
    const { deps, repo, events } = setupComunidad();
    const review = await createReview(deps, ANA, PLAN, input());
    expect(review).toMatchObject({
      planId: PLAN,
      author: { name: "Ana", profileLink: { username: "ana", profileId: ANA } },
      stars: 4,
      tags: ["exact_times"],
      text: "Muy bien elegido",
      media: [],
      tripMonth: "2027-10",
      edited: false,
      mine: true,
    });
    expect(await repo.findById(review.id)).toMatchObject({
      tripId: TRIP,
      tripStartDate: "2027-10-14",
      tripEndDate: "2027-10-17",
      tripTimeZone: "Asia/Tokyo",
      planVersion: 2,
      status: "visible",
      deletedByAuthor: false,
    });
    expect(events).toEqual([
      expect.objectContaining({
        type: "comunidad.ReviewCreated",
        planId: PLAN,
        reviewId: review.id,
        planAuthorProfileId: ZOE,
        planTitle: "Kioto en 3 días",
      }),
      expect.objectContaining({
        type: "comunidad.PlanRatingChanged",
        planId: PLAN,
        average: 4,
        count: 1,
      }),
    ]);
  });

  it("a second review by the same person is ALREADY_REVIEWED (409)", async () => {
    const { deps } = setupComunidad();
    await createReview(deps, ANA, PLAN, input());
    await expect(createReview(deps, ANA, PLAN, input({ stars: 2 }))).rejects.toMatchObject({
      code: "ALREADY_REVIEWED",
      status: 409,
    });
  });

  it("two at once leave one review: the other is ALREADY_REVIEWED", async () => {
    const { deps, repo } = setupComunidad();
    const results = await Promise.allSettled([
      createReview(deps, ANA, PLAN, input()),
      createReview(deps, ANA, PLAN, input()),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "ALREADY_REVIEWED" },
    });
    expect(await repo.histogram(PLAN)).toMatchObject({ 4: 1 });
  });

  it("7 photos or a text of 1001 characters are a 400", async () => {
    const { deps } = setupComunidad();
    const seven = Array.from({ length: 7 }, () => ({
      kind: "trip" as const,
      photoId: PHOTO,
      people: "none" as const,
    }));
    await expect(createReview(deps, ANA, PLAN, input({ media: seven }))).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      createReview(deps, ANA, PLAN, input({ text: "x".repeat(1001) })),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("refuses with REVIEW_NOT_ALLOWED who did not travel, the author and another trip id", async () => {
    const { deps, eligibility } = setupComunidad();
    for (const who of [LEO, ZOE]) {
      await expect(createReview(deps, who, PLAN, input())).rejects.toMatchObject({
        code: "REVIEW_NOT_ALLOWED",
        status: 403,
      });
    }
    await expect(createReview(deps, ANA, PLAN, input({ tripId: TRIP_2 }))).rejects.toMatchObject({
      code: "REVIEW_NOT_ALLOWED",
    });
    eligibility.set(TOM, PLAN, [tokyoTrip({ startDate: "2027-10-21", endDate: "2027-10-24" })]);
    await expect(createReview(deps, TOM, PLAN, input())).rejects.toMatchObject({
      code: "REVIEW_NOT_ALLOWED",
    });
  });

  it("a plan that is not public is a 404", async () => {
    const { deps } = setupComunidad();
    await expect(createReview(deps, ANA, HIDDEN_PLAN, input())).rejects.toMatchObject({
      status: 404,
    });
  });

  it("copies photos from the trip album and attaches an upload, in order", async () => {
    const { deps, media, repo } = setupComunidad();
    await uploadReviewPhoto(deps, ANA, PLAN, upload(UPLOAD));
    const review = await createReview(
      deps,
      ANA,
      PLAN,
      input({
        media: [
          { kind: "upload", mediaId: UPLOAD },
          { kind: "trip", photoId: PHOTO, people: "permission" },
        ],
      }),
    );
    expect(review.media).toEqual([
      { id: UPLOAD, width: 800, height: 600 },
      { id: expect.any(String) as string, width: 1200, height: 800 },
    ]);
    // La subida pasa a la reseña: sus ficheros pendientes se borran.
    expect([...media.files].filter((k) => k.startsWith("reviews/pending/"))).toEqual([]);
    expect(media.keysOf(review.id)).toHaveLength(4);
    // La copia recuerda de qué foto del álbum salió (para quitarla si su autora borra la cuenta).
    const rows = await repo.listMedia([review.id]);
    expect(rows.map((m) => m.sourceMediaId)).toEqual([null, PHOTO]);
  });

  it("a photo that is not in the trip (or not visible to me) is REVIEW_MEDIA_MISSING and nothing stays", async () => {
    const { deps, media, repo } = setupComunidad();
    const missing = "40000000-0000-4000-8000-0000000000ff";
    await expect(
      createReview(
        deps,
        ANA,
        PLAN,
        input({
          media: [
            { kind: "trip", photoId: PHOTO, people: "none" },
            { kind: "trip", photoId: missing, people: "none" },
          ],
        }),
      ),
    ).rejects.toMatchObject({
      code: "REVIEW_MEDIA_MISSING",
      status: 409,
      details: { mediaIds: [missing] },
    });
    expect([...media.files]).toEqual([]);
    expect(await repo.findByAuthor(PLAN, ANA)).toBeNull();
  });

  it("someone else's upload, or one older than 24 h, is missing; the old one is cleaned up", async () => {
    const { deps, media, clock } = setupComunidad();
    await uploadReviewPhoto(deps, TOM, PLAN, upload(UPLOAD));
    await expect(
      createReview(deps, ANA, PLAN, input({ media: [{ kind: "upload", mediaId: UPLOAD }] })),
    ).rejects.toMatchObject({ code: "REVIEW_MEDIA_MISSING" });
    clock.now = NOW + 25 * 60 * 60 * 1000;
    await expect(
      createReview(deps, TOM, PLAN, input({ media: [{ kind: "upload", mediaId: UPLOAD }] })),
    ).rejects.toMatchObject({ code: "REVIEW_MEDIA_MISSING" });
    expect([...media.files]).toEqual([]);
  });

  it(`caps the reviews at ${String(REVIEWS_PER_DAY)} per person in 24 h with RATE_LIMITED`, async () => {
    const { deps, plans, eligibility } = setupComunidad();
    for (let i = 0; i <= REVIEWS_PER_DAY; i += 1) {
      const planId = `30000000-0000-4000-8000-1${String(i).padStart(11, "0")}`;
      plans.set(planId, { authorProfileId: ZOE, visible: true, title: "P", publishedVersion: 1 });
      eligibility.set(ANA, planId, [tokyoTrip()]);
      const attempt = createReview(deps, ANA, planId, input());
      if (i < REVIEWS_PER_DAY) await attempt;
      else await expect(attempt).rejects.toMatchObject({ code: "RATE_LIMITED", status: 429 });
    }
  });
  it("deleting does not free a place in the cap: create, delete and create again still count", async () => {
    const { deps, events } = setupComunidad();
    for (let i = 0; i < REVIEWS_PER_DAY; i += 1) {
      const created = await createReview(deps, ANA, PLAN, input());
      await deleteReview(deps, ANA, created.id);
    }
    await expect(createReview(deps, ANA, PLAN, input())).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
    await createReview(deps, TOM, PLAN, input());
    // Zoe solo recibe un aviso por persona y plan, por muchas veces que se vuelva a escribir.
    expect(events.filter((e) => e.type === "comunidad.ReviewCreated")).toHaveLength(2);
  });

  it("an upload another save took in the meantime is REVIEW_MEDIA_MISSING and no review stays", async () => {
    const { deps, repo } = setupComunidad();
    await uploadReviewPhoto(deps, ANA, PLAN, upload(UPLOAD));
    const original = repo.withTransaction.bind(repo);
    repo.withTransaction = async (fn) => {
      repo.withTransaction = original;
      // Otra petición de Ana (la reseña de otro plan) se lleva la misma subida justo antes.
      const keys = { mainKey: "m", previewKey: "p" };
      await original((tx) =>
        tx.attachMedia(UPLOAD, "50000000-0000-4000-8000-0000000000ff", 0, keys),
      );
      return original(fn);
    };
    await expect(
      createReview(deps, ANA, PLAN, input({ media: [{ kind: "upload", mediaId: UPLOAD }] })),
    ).rejects.toMatchObject({ code: "REVIEW_MEDIA_MISSING", status: 409 });
    expect(await repo.findByAuthor(PLAN, ANA)).toBeNull();
  });
});

describe("updateReview and deleteReview", () => {
  it("editing changes the stars, marks it edited and publishes the rating again", async () => {
    const { deps, events, clock } = setupComunidad();
    const created = await createReview(deps, ANA, PLAN, input());
    events.length = 0;
    clock.now += 60_000;
    const edited = await updateReview(deps, ANA, created.id, {
      stars: 2,
      tags: [],
      text: null,
      media: [],
    });
    expect(edited).toMatchObject({ stars: 2, tags: [], text: null, edited: true });
    expect(events).toEqual([
      expect.objectContaining({ type: "comunidad.PlanRatingChanged", average: 2, count: 1 }),
    ]);
  });

  it("the rating's occurredAt is taken with the plan reserved, so planes can drop a late one", async () => {
    const { deps, repo, events } = setupComunidad();
    let t = Date.parse("2027-10-20T12:00:00Z");
    deps.now = () => new Date((t += 1000));
    // Cada transacción que reserva el plan: desde que lo reserva hasta que termina.
    const spans: { from: number; to: number }[] = [];
    const locks: number[] = [];
    const lockPlan = repo.lockPlan.bind(repo);
    repo.lockPlan = async () => {
      await lockPlan();
      locks.push(deps.now().getTime());
    };
    const withTransaction = repo.withTransaction.bind(repo);
    repo.withTransaction = <T>(fn: (tx: ReviewRepository) => Promise<T>) =>
      withTransaction(async (tx) => {
        const before = locks.length;
        const result = await fn(tx);
        const from = locks[before];
        if (from !== undefined) spans.push({ from, to: deps.now().getTime() });
        return result;
      });
    const created = await createReview(deps, ANA, PLAN, input());
    await updateReview(deps, ANA, created.id, { stars: 2, tags: [], text: null, media: [] });
    await deleteReview(deps, ANA, created.id);
    const ratings = events.filter((e) => e.type === "comunidad.PlanRatingChanged");
    expect(ratings).toHaveLength(3);
    expect(spans).toHaveLength(3);
    ratings.forEach((rating, i) => {
      expect(rating.occurredAt.getTime()).toBeGreaterThan(spans[i]?.from ?? Infinity);
      expect(rating.occurredAt.getTime()).toBeLessThan(spans[i]?.to ?? -Infinity);
    });
  });

  it("editing keeps a photo by its id, drops another and adds a new one", async () => {
    const { deps, media } = setupComunidad();
    const created = await createReview(
      deps,
      ANA,
      PLAN,
      input({
        media: [
          { kind: "trip", photoId: PHOTO, people: "none" },
          { kind: "trip", photoId: PHOTO_2, people: "none" },
        ],
      }),
    );
    const [kept, dropped] = created.media as unknown as [{ id: string }, { id: string }];
    await uploadReviewPhoto(deps, ANA, PLAN, upload(UPLOAD));
    const edited = await updateReview(deps, ANA, created.id, {
      stars: 4,
      tags: [],
      text: null,
      media: [
        { kind: "upload", mediaId: UPLOAD },
        { kind: "upload", mediaId: kept.id },
      ],
    });
    expect(edited.media.map((m) => m.id)).toEqual([UPLOAD, kept.id]);
    expect(media.keysOf(created.id).some((k) => k.includes(dropped.id))).toBe(false);
  });

  it("two edits at once with the same new upload: the one that loses keeps the winner's files", async () => {
    const { deps, repo, media } = setupComunidad();
    const created = await createReview(deps, ANA, PLAN, input());
    await uploadReviewPhoto(deps, ANA, PLAN, upload(UPLOAD));
    const edit = {
      stars: 5,
      tags: [],
      text: null,
      media: [{ kind: "upload" as const, mediaId: UPLOAD }],
    };
    // Doble toque o reintento de la app: las dos copian la subida antes de que ninguna confirme.
    const results = await Promise.allSettled([
      updateReview(deps, ANA, created.id, edit),
      updateReview(deps, ANA, created.id, edit),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "REVIEW_MEDIA_MISSING" },
    });
    const [row] = await repo.listMedia([created.id]);
    expect(row?.id).toBe(UPLOAD);
    expect(media.files.has(row?.mainKey ?? "")).toBe(true);
    expect(media.files.has(row?.previewKey ?? "")).toBe(true);
    await expect(serveReviewMedia(deps, created.id, UPLOAD, "main")).resolves.toMatchObject({
      contentType: "image/jpeg",
    });
  });

  it("only the author edits or deletes (404 for anyone else)", async () => {
    const { deps } = setupComunidad();
    const created = await createReview(deps, ANA, PLAN, input());
    const content = { stars: 1, tags: [], text: null, media: [] };
    await expect(updateReview(deps, TOM, created.id, content)).rejects.toMatchObject({
      status: 404,
    });
    await expect(deleteReview(deps, TOM, created.id)).rejects.toMatchObject({ status: 404 });
  });

  it("deleting recalculates the rating to null when none is left", async () => {
    const { deps, events, repo, media } = setupComunidad();
    const created = await createReview(
      deps,
      ANA,
      PLAN,
      input({ media: [{ kind: "trip", photoId: PHOTO, people: "none" }] }),
    );
    events.length = 0;
    await deleteReview(deps, ANA, created.id);
    expect(await repo.findById(created.id)).toBeNull();
    expect(media.keysOf(created.id)).toEqual([]);
    expect(events).toEqual([
      expect.objectContaining({ type: "comunidad.PlanRatingChanged", average: null, count: 0 }),
    ]);
    // Borrada (sin moderación), puede volver a reseñar.
    await expect(createReview(deps, ANA, PLAN, input())).resolves.toMatchObject({ stars: 4 });
  });

  it("a hidden review cannot be edited (404)", async () => {
    const { deps, repo } = setupComunidad();
    const created = await createReview(deps, ANA, PLAN, input());
    const stored = await repo.findById(created.id);
    await repo.update({ ...(stored as NonNullable<typeof stored>), status: "hidden" });
    await expect(
      updateReview(deps, ANA, created.id, { stars: 5, tags: [], text: null, media: [] }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("an edit that races a moderation hide leaves it hidden and is a 404", async () => {
    const { deps, repo, events } = setupComunidad();
    const created = await createReview(deps, ANA, PLAN, input());
    const stored = await repo.findById(created.id);
    const hidden = { ...(stored as NonNullable<typeof stored>), status: "hidden" as const };
    const original = repo.withTransaction.bind(repo);
    repo.withTransaction = async (fn) => {
      repo.withTransaction = original;
      await repo.update(hidden);
      return original(fn);
    };
    events.length = 0;
    await expect(
      updateReview(deps, ANA, created.id, { stars: 1, tags: [], text: "Otra", media: [] }),
    ).rejects.toMatchObject({ status: 404 });
    expect(await repo.findById(created.id)).toMatchObject({ status: "hidden", stars: 4 });
    expect(events).toEqual([]);
  });

  it("a delete that races a moderation hide empties it and keeps the row and the mark", async () => {
    const { deps, repo, events } = setupComunidad();
    const created = await createReview(
      deps,
      ANA,
      PLAN,
      input({ media: [{ kind: "trip", photoId: PHOTO, people: "none" }] }),
    );
    const stored = await repo.findById(created.id);
    const hidden = { ...(stored as NonNullable<typeof stored>), status: "hidden" as const };
    const original = repo.withTransaction.bind(repo);
    repo.withTransaction = async (fn) => {
      repo.withTransaction = original;
      await repo.update(hidden);
      return original(fn);
    };
    events.length = 0;
    await deleteReview(deps, ANA, created.id);
    expect(await repo.findById(created.id)).toMatchObject({
      status: "hidden",
      deletedByAuthor: true,
      text: null,
      tags: [],
    });
    expect(await repo.listMedia([created.id])).toEqual([]);
    expect(events).toEqual([]);
    await expect(createReview(deps, ANA, PLAN, input())).rejects.toMatchObject({
      code: "ALREADY_REVIEWED",
    });
  });

  it("deleting a hidden review empties it and keeps the mark; a new one is ALREADY_REVIEWED", async () => {
    const { deps, repo, media, events } = setupComunidad();
    const created = await createReview(
      deps,
      ANA,
      PLAN,
      input({ media: [{ kind: "trip", photoId: PHOTO, people: "none" }] }),
    );
    const stored = await repo.findById(created.id);
    await repo.update({ ...(stored as NonNullable<typeof stored>), status: "hidden" });
    events.length = 0;
    await deleteReview(deps, ANA, created.id);
    expect(await repo.findById(created.id)).toMatchObject({
      status: "hidden",
      deletedByAuthor: true,
      text: null,
      tags: [],
    });
    expect(await repo.listMedia([created.id])).toEqual([]);
    expect(media.keysOf(created.id)).toEqual([]);
    // Una oculta no cuenta en la nota: borrarla no la cambia.
    expect(events).toEqual([]);
    await expect(createReview(deps, ANA, PLAN, input())).rejects.toMatchObject({
      code: "ALREADY_REVIEWED",
    });
  });
});

describe("listReviews", () => {
  it("without a session the permission is no_session and the summary counts the visible ones", async () => {
    const { deps } = setupComunidad();
    await createReview(deps, ANA, PLAN, input({ stars: 5 }));
    await createReview(deps, TOM, PLAN, input({ stars: 3 }));
    const page = await listReviews(deps, null, PLAN, { filter: "all", limit: 20 });
    expect(page.permission).toEqual({
      allowed: false,
      reason: "no_session",
      trip: null,
      trips: [],
      myReviewId: null,
    });
    expect(page.summary).toEqual({
      average: 4,
      count: 2,
      histogram: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 },
    });
    expect(page.reviews.map((r) => r.author.name)).toEqual(["Tom", "Ana"]);
    expect(page.reviews.every((r) => !r.mine)).toBe(true);
    // Sin «Perfil público», el enlace no lleva `@usuario`.
    expect(page.reviews[0]?.author.profileLink).toEqual({ username: null, profileId: TOM });
  });

  it("the permission lists every trip it can be reviewed with, the first one as the trip", async () => {
    const { deps, eligibility } = setupComunidad();
    // Ana usó el plan en dos viajes que ya empezaron, y en uno que aún no.
    eligibility.set(ANA, PLAN, [
      tokyoTrip({ tripId: TRIP_2, startDate: "2027-10-18", endDate: "2027-10-19" }),
      tokyoTrip(),
      tokyoTrip({ tripId: "20000000-0000-4000-8000-000000000003", startDate: "2027-11-01" }),
    ]);
    const { permission } = await listReviews(deps, ANA, PLAN, { filter: "all", limit: 20 });
    expect(permission.trip?.tripId).toBe(TRIP);
    expect(permission.trips).toEqual([
      { tripId: TRIP, startDate: "2027-10-14", endDate: "2027-10-17" },
      { tripId: TRIP_2, startDate: "2027-10-18", endDate: "2027-10-19" },
    ]);
  });

  it("the permission says who can review, who already did, the author and who did not travel", async () => {
    const { deps } = setupComunidad();
    const list = (viewer: string) => listReviews(deps, viewer, PLAN, { filter: "all", limit: 20 });
    expect((await list(ANA)).permission).toEqual({
      allowed: true,
      reason: null,
      trip: { tripId: TRIP, startDate: "2027-10-14", endDate: "2027-10-17" },
      trips: [{ tripId: TRIP, startDate: "2027-10-14", endDate: "2027-10-17" }],
      myReviewId: null,
    });
    const mine = await createReview(deps, ANA, PLAN, input());
    expect((await list(ANA)).permission).toEqual({
      allowed: false,
      reason: "already",
      trip: null,
      trips: [],
      myReviewId: mine.id,
    });
    expect((await list(ANA)).reviews[0]?.mine).toBe(true);
    expect((await list(ZOE)).permission.reason).toBe("author");
    expect((await list(LEO)).permission.reason).toBe("not_traveled");
  });

  it("filter=photos only brings the ones with photos", async () => {
    const { deps } = setupComunidad();
    const withPhoto = await createReview(
      deps,
      ANA,
      PLAN,
      input({ media: [{ kind: "trip", photoId: PHOTO, people: "none" }] }),
    );
    await createReview(deps, TOM, PLAN, input());
    const page = await listReviews(deps, null, PLAN, { filter: "photos", limit: 20 });
    expect(page.reviews.map((r) => r.id)).toEqual([withPhoto.id]);
  });

  it("the reviews of someone I hid do not show for me, and do for others", async () => {
    const { deps } = setupComunidad();
    await createReview(deps, ANA, PLAN, input());
    const tom = await createReview(deps, TOM, PLAN, input());
    await hideCreator(deps, LEO, ANA);
    const forLeo = await listReviews(deps, LEO, PLAN, { filter: "all", limit: 20 });
    expect(forLeo.reviews.map((r) => r.id)).toEqual([tom.id]);
    expect((await listReviews(deps, ZOE, PLAN, { filter: "all", limit: 20 })).reviews).toHaveLength(
      2,
    );
  });

  it("pages newest first with a cursor", async () => {
    const { deps, clock } = setupComunidad();
    const ana = await createReview(deps, ANA, PLAN, input());
    clock.now += 1000;
    const tom = await createReview(deps, TOM, PLAN, input());
    const first = await listReviews(deps, null, PLAN, { filter: "all", limit: 1 });
    expect(first.reviews.map((r) => r.id)).toEqual([tom.id]);
    expect(first.nextCursor).not.toBeNull();
    const second = await listReviews(deps, null, PLAN, {
      filter: "all",
      limit: 1,
      cursor: first.nextCursor as string,
    });
    expect(second.reviews.map((r) => r.id)).toEqual([ana.id]);
    expect(second.nextCursor).toBeNull();
  });

  it("a plan that is not public is a 404", async () => {
    const { deps } = setupComunidad();
    await expect(
      listReviews(deps, null, HIDDEN_PLAN, { filter: "all", limit: 20 }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("photos", () => {
  it("an upload is only for someone who can review (or edit their review), and repeating the id returns it", async () => {
    const { deps } = setupComunidad();
    await expect(uploadReviewPhoto(deps, LEO, PLAN, upload(UPLOAD))).rejects.toMatchObject({
      code: "REVIEW_NOT_ALLOWED",
    });
    expect(await uploadReviewPhoto(deps, ANA, PLAN, upload(UPLOAD))).toEqual({ mediaId: UPLOAD });
    expect(await uploadReviewPhoto(deps, ANA, PLAN, upload(UPLOAD))).toEqual({ mediaId: UPLOAD });
    await expect(uploadReviewPhoto(deps, TOM, PLAN, upload(UPLOAD))).rejects.toMatchObject({
      code: "ID_CONFLICT",
      status: 409,
    });
  });

  it("a blurred copy of an album photo keeps its origin, so it leaves with that photo", async () => {
    const { deps, repo } = setupComunidad();
    await uploadReviewPhoto(deps, ANA, PLAN, { ...upload(UPLOAD), blurredFrom: PHOTO });
    expect(await repo.findMedia(UPLOAD)).toMatchObject({ reviewId: null, sourceMediaId: PHOTO });
    const review = await createReview(
      deps,
      ANA,
      PLAN,
      input({ media: [{ kind: "upload", mediaId: UPLOAD }] }),
    );
    expect(await repo.findMedia(UPLOAD)).toMatchObject({
      reviewId: review.id,
      sourceMediaId: PHOTO,
    });
    expect(await repo.removeMediaBySource([PHOTO])).toEqual([{ id: UPLOAD, reviewId: review.id }]);
  });

  it("a blurred copy of a photo that is not of my trip with the plan is refused", async () => {
    const { deps, repo, media, eligibility } = setupComunidad();
    const OTHER = "40000000-0000-4000-8000-000000000009";
    // Tom ve esa foto en su viaje, pero Ana no.
    media.addTripPhoto(TOM, TRIP, OTHER);
    await expect(
      uploadReviewPhoto(deps, ANA, PLAN, { ...upload(UPLOAD), blurredFrom: OTHER }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
    expect(await repo.findMedia(UPLOAD)).toBeNull();
    // Una foto de otro viaje suyo con el plan sí se sube, pero no entra en la reseña de este viaje.
    eligibility.set(ANA, PLAN, [tokyoTrip(), tokyoTrip({ tripId: TRIP_2 })]);
    media.addTripPhoto(ANA, TRIP_2, OTHER);
    await uploadReviewPhoto(deps, ANA, PLAN, { ...upload(UPLOAD), blurredFrom: OTHER });
    await expect(
      createReview(deps, ANA, PLAN, input({ media: [{ kind: "upload", mediaId: UPLOAD }] })),
    ).rejects.toMatchObject({ code: "REVIEW_MEDIA_MISSING", status: 409 });
  });

  it("a review photo is served while the review is visible", async () => {
    const { deps, repo } = setupComunidad();
    const created = await createReview(
      deps,
      ANA,
      PLAN,
      input({ media: [{ kind: "trip", photoId: PHOTO, people: "none" }] }),
    );
    const mediaId = (created.media[0] as { id: string }).id;
    expect(await serveReviewMedia(deps, created.id, mediaId, "preview")).toMatchObject({
      contentType: "image/jpeg",
    });
    await expect(
      serveReviewMedia(deps, created.id, "70000000-0000-4000-8000-000000000001", "main"),
    ).rejects.toMatchObject({ status: 404 });
    const stored = await repo.findById(created.id);
    await repo.update({ ...(stored as NonNullable<typeof stored>), status: "hidden" });
    await expect(serveReviewMedia(deps, created.id, mediaId, "main")).rejects.toMatchObject({
      status: 404,
    });
  });
});
