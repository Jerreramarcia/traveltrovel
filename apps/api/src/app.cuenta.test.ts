import {
  DataExportSchema,
  ModerationQueueSchema,
  NotificationPageSchema,
  PhotoSchema,
  PlanSchema,
  ReviewListSchema,
  ReviewSchema,
  TripSchema,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
import { reindexPlan } from "./modules/planes/index.js";
import { buildPlan } from "./modules/planes/testing/fixtures.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const TRIP = {
  name: "Kioto",
  destination: {
    name: "Kioto",
    address: "Japón",
    lat: 35.0116,
    lng: 135.7681,
    source: "search",
    ref: null,
  },
  startDate: "2026-12-20",
  endDate: "2026-12-23",
};
/** Un JPEG mínimo sin metadatos. */
const JPEG = (() => {
  const bytes = new Uint8Array(64).fill(5);
  bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
  return bytes;
})();

/**
 * Zoe publicó «Kioto en 3 días». Ana lo usó en su viaje, al que se unió Tom; los dos lo reseñan. Tom
 * subió una foto al álbum de Ana y otra a un viaje suyo (solo él), y las dos están copiadas en la
 * versión publicada del plan de Zoe.
 */
async function setup() {
  const identidad = testIdentidad();
  // 12:00 UTC del 20 de diciembre: el viaje a Kioto ya ha empezado.
  identidad.clock.now = Date.parse("2026-12-20T12:00:00Z");
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    ...identidad,
    now: () => identidad.clock.now,
  });
  const call = async (method: string, path: string, token?: string, body?: unknown) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined || body instanceof FormData
          ? {}
          : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined
        ? {}
        : { body: body instanceof FormData ? body : JSON.stringify(body) }),
    });
  async function person(email: string, name: string) {
    await call("POST", "/v1/identidad/registro", undefined, {
      name,
      email,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    await call("POST", "/v1/identidad/verificar", undefined, {
      email,
      code: identidad.auth.readCode(email),
    });
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    const token = session.value.accessToken;
    const me = await (await call("GET", "/v1/perfil/yo", token)).json<{ id: string }>();
    return { token, profileId: me.id };
  }
  const ana = await person("ana@example.test", "Ana");
  const tom = await person("tom@example.test", "Tom");
  const zoe = await person("zoe@example.test", "Zoe");
  const rev = await person("rev@example.test", "Rev");
  await identidad.planRepository.addReviewer(rev.profileId);

  const built = buildPlan({
    title: "Kioto en 3 días",
    city: "Kioto",
    country: "JP",
    authorKind: "profile",
    authorProfileId: zoe.profileId,
  });
  await identidad.planRepository.insert(built.plan, built.versions);
  await reindexPlan(
    { plans: identidad.planRepository, search: identidad.searchIndex },
    built.plan.id,
  );
  const planId = built.plan.id;

  const newTrip = async (token: string) =>
    TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
  const trip = await newTrip(ana.token);
  const link = await (
    await call("PUT", `/v1/viajes/${trip.id}/invitaciones/enlace`, ana.token, { role: "traveler" })
  ).json<{ url: string }>();
  const joined = await call(
    "POST",
    `/v1/invitaciones/${link.url.slice(link.url.lastIndexOf("/") + 1)}/aceptar`,
    tom.token,
  );
  expect(joined.status).toBeLessThan(300);
  await identidad.planRepository.recordUse(planId, trip.id);
  const solo = await newTrip(tom.token);

  const upload = async (tripId: string) => {
    const fd = new FormData();
    fd.append("id", crypto.randomUUID());
    fd.append("width", "2048");
    fd.append("height", "1536");
    fd.append("image", new File([JPEG], "foto.jpg", { type: "image/jpeg" }));
    fd.append("thumb", new File([JPEG], "mini.jpg", { type: "image/jpeg" }));
    const res = await call("POST", `/v1/viajes/${tripId}/fotos`, tom.token, fd);
    expect(res.status).toBe(201);
    return PhotoSchema.parse(await res.json());
  };
  const inAnaTrip = await upload(trip.id);
  const inSoloTrip = await upload(solo.id);
  // Las dos copiadas en la versión publicada del plan de Zoe, con sus ficheros.
  const copies = [inAnaTrip, inSoloTrip].map((photo, position) => {
    const id = crypto.randomUUID();
    const storageKey = `plans/${planId}/1/${id}`;
    return {
      id,
      planId,
      version: 1,
      stopId: null,
      kind: "photo" as const,
      storageKey,
      thumbOrPosterKey: `${storageKey}-thumb`,
      width: 2048,
      height: 1536,
      durationSeconds: null,
      size: JPEG.byteLength,
      position,
      sourceMediaId: photo.id,
      blurredFrom: null,
      people: "none" as const,
      createdAt: new Date(identidad.clock.now),
    };
  });
  await identidad.planMediaRepository.insertMany(copies);
  for (const copy of copies) {
    for (const key of [copy.storageKey, copy.thumbOrPosterKey]) {
      await identidad.fileStorage.put(key, JPEG.slice().buffer, {
        contentType: "image/jpeg",
        size: JPEG.byteLength,
      });
    }
  }
  const stopId = built.versions[0]?.itinerary[0]?.stops[0]?.id ?? "";
  return { identidad, call, ana, tom, zoe, rev, planId, trip, copies, inAnaTrip, stopId };
}

const review = (tripId: string, stars: number) => ({
  tripId,
  stars,
  tags: [],
  text: "Bien",
  media: [],
});

describe("borrar la cuenta (fase 6b)", () => {
  it("quita sus reseñas (la nota queda con la otra), sus denuncias y sus fotos copiadas en el plan de otra persona, que sigue publicado y recibe el aviso", async () => {
    const { identidad, call, ana, tom, zoe, rev, planId, trip, copies } = await setup();
    const reviews = `/v1/planes/${planId}/resenas`;
    expect((await call("POST", reviews, ana.token, review(trip.id, 2))).status).toBe(201);
    const tomReview = ReviewSchema.parse(
      await (await call("POST", reviews, tom.token, review(trip.id, 4))).json(),
    );
    expect(
      (
        await call("POST", "/v1/denuncias", tom.token, {
          targetType: "plan",
          targetId: planId,
          reason: "false_info",
        })
      ).status,
    ).toBe(201);
    expect((await call("PUT", `/v1/creadores-ocultos/${zoe.profileId}`, tom.token)).status).toBe(
      204,
    );

    // «Descargar mis datos» lleva su parte de comunidad.
    const data = DataExportSchema.parse(
      await (await call("GET", "/v1/perfil/yo/datos", tom.token)).json(),
    );
    expect(data.comunidad).toMatchObject({
      reviews: [{ id: tomReview.id, planId, stars: 4 }],
      reports: [{ targetType: "plan", targetId: planId, reason: "false_info" }],
      hiddenCreators: [{ profileId: zoe.profileId }],
    });

    const deleted = await call("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" });
    expect(deleted.status).toBe(204);

    const list = ReviewListSchema.parse(await (await call("GET", reviews)).json());
    expect(list.summary).toMatchObject({ average: 2, count: 1 });
    expect(list.reviews.map((r) => r.id)).not.toContain(tomReview.id);
    const queue = ModerationQueueSchema.parse(
      await (await call("GET", "/v1/revision/denuncias", rev.token)).json(),
    );
    expect(queue.items).toEqual([]);

    // Sus dos fotos salen del plan (filas y ficheros); el plan sigue publicado, con su nota.
    expect(await identidad.planMediaRepository.listForPlan(planId, 1)).toEqual([]);
    for (const copy of copies) {
      expect(identidad.fileStorage.keys()).not.toContain(copy.storageKey);
      expect(identidad.fileStorage.keys()).not.toContain(copy.thumbOrPosterKey);
    }
    const plan = await call("GET", `/v1/planes/${planId}`);
    expect(plan.status).toBe(200);
    const ficha = PlanSchema.parse(await plan.json());
    expect(ficha.media).toEqual([]);
    expect(ficha.rating).toEqual({ average: 2, count: 1 });
    expect((await identidad.planRepository.findById(planId))?.status).toBe("published");

    const notices = NotificationPageSchema.parse(
      await (await call("GET", "/v1/notificaciones", zoe.token)).json(),
    ).items.filter((n) => n.type === "media_removed_account_deleted");
    expect(notices).toEqual([
      expect.objectContaining({
        planId,
        tripName: "Kioto en 3 días",
        detail: expect.objectContaining({ count: 2 }) as unknown,
      }),
    ]);
  });

  it("quita la copia de su foto del álbum de la reseña de otra persona (404 y fuera de R2); la reseña sigue con las demás", async () => {
    const { identidad, call, ana, tom, planId, trip, inAnaTrip, stopId } = await setup();
    const reviews = `/v1/planes/${planId}/resenas`;
    const uploadId = crypto.randomUUID();
    const fd = new FormData();
    fd.append("id", uploadId);
    fd.append("width", "800");
    fd.append("height", "600");
    fd.append("people", "none");
    fd.append("image", new File([JPEG], "foto.jpg", { type: "image/jpeg" }));
    fd.append("thumb", new File([JPEG], "mini.jpg", { type: "image/jpeg" }));
    expect((await call("POST", `${reviews}/fotos`, ana.token, fd)).status).toBe(201);
    const created = await call("POST", reviews, ana.token, {
      ...review(trip.id, 5),
      media: [
        { kind: "trip", photoId: inAnaTrip.id, people: "none" },
        { kind: "upload", mediaId: uploadId },
      ],
    });
    expect(created.status).toBe(201);
    const anaReview = ReviewSchema.parse(await created.json());
    const [tomCopy, anaUpload] = anaReview.media;
    if (!tomCopy || !anaUpload) throw new Error("faltan fotos");
    const photo = (mediaId: string) => `/v1/resenas/${anaReview.id}/fotos/${mediaId}/main`;
    expect((await call("GET", photo(tomCopy.id))).status).toBe(200);
    const keysOf = (mediaId: string) =>
      identidad.fileStorage
        .keys()
        .filter((k) => k.startsWith(`reviews/${anaReview.id}/${mediaId}/`));
    expect(keysOf(tomCopy.id)).toHaveLength(2);

    // Tom también avisó de un cambio en una parada: va en su descarga de datos.
    expect(
      (
        await call("POST", `/v1/planes/${planId}/paradas/${stopId}/aviso`, tom.token, {
          kind: "closed",
          text: "Cerrado por obras",
        })
      ).status,
    ).toBe(201);
    const data = DataExportSchema.parse(
      await (await call("GET", "/v1/perfil/yo/datos", tom.token)).json(),
    );
    expect(data.comunidad?.stopNotices).toEqual([
      expect.objectContaining({ planId, stopId, kind: "closed", text: "Cerrado por obras" }),
    ]);

    const deleted = await call("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" });
    expect(deleted.status).toBe(204);
    expect((await call("GET", photo(tomCopy.id))).status).toBe(404);
    expect(keysOf(tomCopy.id)).toEqual([]);
    expect((await call("GET", photo(anaUpload.id))).status).toBe(200);
    const after = ReviewListSchema.parse(await (await call("GET", reviews)).json());
    expect(after.reviews.find((r) => r.id === anaReview.id)?.media.map((m) => m.id)).toEqual([
      anaUpload.id,
    ]);
    expect(after.summary).toMatchObject({ average: 5, count: 1 });
  });

  it("borrar la cuenta del creador borra su plan y con él sus reseñas y sus fotos", async () => {
    const { identidad, call, ana, zoe, planId, trip } = await setup();
    const reviews = `/v1/planes/${planId}/resenas`;
    const fd = new FormData();
    const uploadId = crypto.randomUUID();
    fd.append("id", uploadId);
    fd.append("width", "800");
    fd.append("height", "600");
    fd.append("people", "none");
    fd.append("image", new File([JPEG], "foto.jpg", { type: "image/jpeg" }));
    fd.append("thumb", new File([JPEG], "mini.jpg", { type: "image/jpeg" }));
    expect((await call("POST", `${reviews}/fotos`, ana.token, fd)).status).toBe(201);
    const created = ReviewSchema.parse(
      await (
        await call("POST", reviews, ana.token, {
          ...review(trip.id, 5),
          media: [{ kind: "upload", mediaId: uploadId }],
        })
      ).json(),
    );
    const reviewKeys = () =>
      identidad.fileStorage.keys().filter((k) => k.startsWith(`reviews/${created.id}/`));
    expect(reviewKeys().length).toBeGreaterThan(0);

    const deleted = await call("DELETE", "/v1/perfil/yo", zoe.token, { confirmation: "ELIMINAR" });
    expect(deleted.status).toBe(204);
    expect(await identidad.planRepository.findById(planId)).toBeNull();
    expect(await identidad.reviewRepository.findById(created.id)).toBeNull();
    expect(reviewKeys()).toEqual([]);
  });
});
