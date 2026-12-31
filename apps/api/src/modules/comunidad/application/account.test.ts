import type { DomainEvent } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createDataExportRegistry } from "../../../platform/data-export.js";
import { createEventBus } from "../../../platform/events.js";
import {
  ANA,
  LEO,
  LIST,
  PHOTO,
  PHOTO_2,
  PLAN,
  REVIEWER,
  STOP,
  TOM,
  TRIP,
  ZOE,
  setupModeracion,
} from "../testing/setup.js";
import {
  deleteAccountCommunity,
  deletePlanReviews,
  exportCommunity,
  registerComunidadAccount,
  registerComunidadAccountMedia,
  removeAccountReviewMedia,
  type ComunidadAccountDeps,
} from "./account.js";
import { hideCreator } from "./hidden-creators.js";
import { moderate, moderationQueue } from "./moderation-use-cases.js";
import { createReport } from "./report-use-cases.js";
import { createReview, uploadReviewPhoto } from "./review-use-cases.js";
import { createStopNotice } from "./stop-notice-use-cases.js";

const UPLOAD = "60000000-0000-4000-8000-000000000001";
const PENDING = "60000000-0000-4000-8000-000000000002";
const upload = (id: string) => ({
  id,
  width: 800,
  height: 600,
  people: "none" as const,
  files: () => Promise.resolve({ image: new ArrayBuffer(3), thumb: new ArrayBuffer(3) }),
});
const content = (stars: number, media: { kind: "upload"; mediaId: string }[] = []) => ({
  tripId: TRIP,
  stars,
  tags: [],
  text: "Bien",
  media,
});
const ratings = (events: DomainEvent[]) =>
  events.filter((e) => e.type === "comunidad.PlanRatingChanged");

/**
 * Ana reseña `PLAN` (2 estrellas, con una foto) y Tom también (4); Ana denuncia la lista de Tom y Tom
 * el plan; Ana avisa de un cambio, deja una foto subida sin usar, oculta a Zoe y Leo la oculta a ella.
 */
async function anaWithEverything() {
  const setup = setupModeracion();
  const { reviewDeps, deps, repo, reports, media } = setup;
  await uploadReviewPhoto(reviewDeps, ANA, PLAN, upload(UPLOAD));
  const anaReview = await createReview(
    reviewDeps,
    ANA,
    PLAN,
    content(2, [{ kind: "upload", mediaId: UPLOAD }]),
  );
  const tomReview = await createReview(reviewDeps, TOM, PLAN, content(4));
  await createReport(deps, ANA, {
    targetType: "list",
    targetId: LIST,
    reason: "spam",
    text: "Publicidad",
  });
  await createReport(deps, TOM, { targetType: "plan", targetId: PLAN, reason: "false_info" });
  await createStopNotice(deps, ANA, PLAN, STOP, { kind: "closed", text: null });
  await uploadReviewPhoto(reviewDeps, ANA, PLAN, upload(PENDING));
  await hideCreator(reviewDeps, ANA, ZOE);
  await hideCreator(reviewDeps, LEO, ANA);
  await repo.claimReviewPrompt({ tripId: TRIP, planId: PLAN, profileId: ANA, sentAt: new Date() });
  const account: ComunidadAccountDeps = {
    repo,
    reports,
    media,
    events: reviewDeps.events,
    now: () => reviewDeps.now(),
  };
  setup.events.length = 0;
  return { ...setup, account, anaReview, tomReview };
}

describe("borrar la cuenta en comunidad", () => {
  it("borra sus reseñas con sus fotos y la nota queda con la de Tom", async () => {
    const { account, repo, media, events, anaReview, tomReview } = await anaWithEverything();
    expect(media.keysOf(anaReview.id)).toHaveLength(2);
    await deleteAccountCommunity(account, ANA);
    expect(await repo.findById(anaReview.id)).toBeNull();
    expect(await repo.listMedia([anaReview.id])).toEqual([]);
    expect(media.keysOf(anaReview.id)).toEqual([]);
    expect(await repo.findById(tomReview.id)).not.toBeNull();
    expect(ratings(events)).toEqual([
      expect.objectContaining({ planId: PLAN, average: 4, count: 1 }),
    ]);
  });

  it("borra sus denuncias (salen de la bandeja), sus avisos de cambio, sus ocultaciones y las que le apuntan", async () => {
    const { account, deps, repo, reports, media } = await anaWithEverything();
    await deleteAccountCommunity(account, ANA);
    const queue = await moderationQueue(deps, REVIEWER, {});
    expect(queue.items.map((i) => i.targetKey)).toEqual([`plan:${PLAN}`]);
    expect(await reports.listByReporter(ANA)).toEqual([]);
    expect(await reports.countStopNoticesSince(ANA, new Date(0))).toBe(0);
    expect(await repo.listHiddenCreators(ANA)).toEqual([]);
    expect(await repo.listHiddenCreators(LEO)).toEqual([]);
    expect(await repo.hasCreated(ANA, PLAN)).toBe(false);
    expect(await repo.listPrompted(TRIP, PLAN)).toEqual([]);
    // La foto subida y sin usar: fila y ficheros fuera.
    expect(await repo.findMedia(PENDING)).toBeNull();
    expect([...media.files].filter((k) => k.includes(PENDING))).toEqual([]);
  });

  it("una reseña suya oculta por la moderación se borra sin publicar la nota (no contaba)", async () => {
    const { account, deps, repo, events, anaReview } = await anaWithEverything();
    await createReport(deps, LEO, { targetType: "review", targetId: anaReview.id, reason: "spam" });
    await moderate(deps, REVIEWER, `review:${anaReview.id}`, { action: "hide", reason: "own" });
    events.length = 0;
    await deleteAccountCommunity(account, ANA);
    expect(await repo.findById(anaReview.id)).toBeNull();
    expect(ratings(events)).toEqual([]);
  });

  it("si falla una reseña, sigue con lo demás y el error sale al final", async () => {
    const { account, repo, reports, anaReview } = await anaWithEverything();
    const original = account.media.deleteForReview.bind(account.media);
    account.media.deleteForReview = (id) =>
      id === anaReview.id ? Promise.reject(new Error("R2 caído")) : original(id);
    await expect(deleteAccountCommunity(account, ANA)).rejects.toThrow("R2 caído");
    expect(await repo.findById(anaReview.id)).toBeNull();
    expect(await reports.listByReporter(ANA)).toEqual([]);
    expect(await repo.listHiddenCreators(ANA)).toEqual([]);
  });

  it("cada paso de la limpieza va por su cuenta: si uno falla, los demás se hacen y sale el primer error", async () => {
    const { account, repo, reports, media } = await anaWithEverything();
    repo.listPendingBefore = () => Promise.reject(new Error("pendientes caídas"));
    repo.forgetProfile = () => Promise.reject(new Error("olvido caído"));
    await expect(deleteAccountCommunity(account, ANA)).rejects.toThrow("pendientes caídas");
    // Las denuncias y los avisos de cambio se borran igual.
    expect(await reports.listByReporter(ANA)).toEqual([]);
    expect(await reports.countStopNoticesSince(ANA, new Date(0))).toBe(0);
    // Sin la lista de pendientes no se sabe qué ficheros borrar: se quedan.
    expect([...media.files].filter((k) => k.includes(PENDING))).toHaveLength(2);
  });
});

describe("fotos de una cuenta borrada en reseñas de otras personas", () => {
  /** Ana reseña con una foto del álbum que subió Tom (`PHOTO`), otra suya (`PHOTO_2`) y una subida. */
  async function anaWithTomsPhoto() {
    const setup = setupModeracion();
    const { reviewDeps, repo, media } = setup;
    await uploadReviewPhoto(reviewDeps, ANA, PLAN, upload(UPLOAD));
    const review = await createReview(reviewDeps, ANA, PLAN, {
      ...content(5),
      media: [
        { kind: "trip", photoId: PHOTO, people: "none" },
        { kind: "trip", photoId: PHOTO_2, people: "none" },
        { kind: "upload", mediaId: UPLOAD },
      ],
    });
    const [tomCopy] = await repo.listMedia([review.id]);
    if (!tomCopy) throw new Error("sin copia");
    const uploaded = {
      idsOf: (profileId: string) => Promise.resolve(profileId === TOM ? [PHOTO] : []),
    };
    return { ...setup, review, tomCopy, deps: { repo, media, uploaded } };
  }

  it("quita su copia (fila y ficheros); la reseña sigue con las demás fotos", async () => {
    const { deps, repo, media, review, tomCopy } = await anaWithTomsPhoto();
    expect(media.keysOf(review.id)).toHaveLength(6);
    await removeAccountReviewMedia(deps, TOM);
    expect(await repo.findMedia(tomCopy.id)).toBeNull();
    expect(media.keysOf(review.id).filter((k) => k.includes(tomCopy.id))).toEqual([]);
    expect(media.keysOf(review.id)).toHaveLength(4);
    expect(await repo.findById(review.id)).toMatchObject({ status: "visible", stars: 5 });
    expect((await repo.listMedia([review.id])).map((m) => m.sourceMediaId)).toEqual([
      PHOTO_2,
      null,
    ]);
    // Sin fotos subidas por esa persona, nada cambia.
    await removeAccountReviewMedia(deps, ZOE);
    expect(await repo.listMedia([review.id])).toHaveLength(2);
  });

  it("registerComunidadAccountMedia lee los ids al recibir AccountDeleted, antes que quien se suscribe después; un fallo se registra", async () => {
    const { deps, repo, tomCopy } = await anaWithTomsPhoto();
    const events = createEventBus();
    const errors: string[] = [];
    let forgotten = false;
    const uploaded = {
      idsOf: (profileId: string) =>
        forgotten ? Promise.resolve([]) : deps.uploaded.idsOf(profileId),
    };
    registerComunidadAccountMedia({
      ...deps,
      uploaded,
      events,
      logger: { error: (message: string) => void errors.push(message) },
    });
    // Como `medios`, que olvida quién subió cada foto.
    events.subscribe("identidad.AccountDeleted", () => {
      forgotten = true;
      return Promise.resolve();
    });
    const deleted = (profileId: string) =>
      ({
        type: "identidad.AccountDeleted",
        authId: `auth-${profileId}`,
        profileId,
        occurredAt: new Date(),
      }) as DomainEvent;
    await events.publish(deleted(TOM));
    expect(await repo.findMedia(tomCopy.id)).toBeNull();

    repo.removeMediaBySource = () => Promise.reject(new Error("base caída"));
    forgotten = false;
    await events.publish(deleted(TOM));
    expect(errors).toEqual([
      "comunidad: identidad.AccountDeleted (fotos en reseñas de otros) handler failed",
    ]);
  });
});

describe("descargar mis datos: comunidad", () => {
  it("lleva mis reseñas, mis denuncias (motivo, cosa y fecha) y los creadores que oculté", async () => {
    const { account, anaReview } = await anaWithEverything();
    const data = await exportCommunity(account, ANA);
    expect(data).toEqual({
      reviews: [
        {
          id: anaReview.id,
          planId: PLAN,
          tripId: TRIP,
          stars: 2,
          tags: [],
          text: "Bien",
          status: "visible",
          photos: 1,
          createdAt: anaReview.createdAt,
          editedAt: null,
        },
      ],
      reports: [
        {
          targetType: "list",
          targetId: LIST,
          planId: null,
          reason: "spam",
          text: "Publicidad",
          status: "open",
          createdAt: expect.any(String) as string,
        },
      ],
      hiddenCreators: [{ profileId: ZOE, createdAt: expect.any(String) as string }],
      stopNotices: [
        {
          planId: PLAN,
          stopId: STOP,
          kind: "closed",
          text: null,
          createdAt: expect.any(String) as string,
        },
      ],
    });
    // Nunca lleva a otras personas que denunciaron ni a la revisora.
    expect(JSON.stringify(data)).not.toContain(TOM);
    expect(JSON.stringify(data)).not.toContain(REVIEWER);
  });
});

describe("borrar un plan en comunidad", () => {
  it("borra sus reseñas con sus fotos y sus «¿Qué tal fue?», sin publicar la nota", async () => {
    const { account, repo, media, events, anaReview, tomReview } = await anaWithEverything();
    await deletePlanReviews(account, PLAN);
    expect(await repo.findById(anaReview.id)).toBeNull();
    expect(await repo.findById(tomReview.id)).toBeNull();
    expect(media.keysOf(anaReview.id)).toEqual([]);
    expect(await repo.listPrompted(TRIP, PLAN)).toEqual([]);
    expect(ratings(events)).toEqual([]);
  });
});

describe("registerComunidadAccount", () => {
  it("escucha AccountDeleted y PlanDeleted, registra la sección comunidad y un fallo no rompe el borrado", async () => {
    const { account, repo, anaReview, tomReview } = await anaWithEverything();
    const events = createEventBus();
    const dataExport = createDataExportRegistry();
    const errors: string[] = [];
    registerComunidadAccount({
      ...account,
      events,
      dataExport,
      logger: { error: (message: string) => void errors.push(message) },
    });
    const exported = await dataExport.collect({ profileId: ANA, authId: "auth-ana" });
    expect(exported.comunidad).toMatchObject({ reviews: [{ id: anaReview.id }] });
    await events.publish({
      type: "identidad.AccountDeleted",
      authId: "auth-ana",
      profileId: ANA,
      occurredAt: new Date(),
    } as DomainEvent);
    expect(await repo.findById(anaReview.id)).toBeNull();
    await events.publish({
      type: "planes.PlanDeleted",
      planId: PLAN,
      occurredAt: new Date(),
    } as DomainEvent);
    expect(await repo.findById(tomReview.id)).toBeNull();

    repo.listByAuthor = () => Promise.reject(new Error("base caída"));
    repo.deletePlan = () => Promise.reject(new Error("base caída"));
    await events.publish({
      type: "identidad.AccountDeleted",
      authId: "auth-tom",
      profileId: TOM,
      occurredAt: new Date(),
    } as DomainEvent);
    await events.publish({
      type: "planes.PlanDeleted",
      planId: PLAN,
      occurredAt: new Date(),
    } as DomainEvent);
    expect(errors).toEqual([
      "comunidad: identidad.AccountDeleted handler failed",
      "comunidad: planes.PlanDeleted handler failed",
    ]);
  });
});
