import {
  HiddenCreatorListSchema,
  InvitationSchema,
  PhotoSchema,
  ReviewListSchema,
  ReviewSchema,
  TripSchema,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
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
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02];
const jpegOf = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(JPEG_HEAD);
  return bytes;
};
let ids = 0;
const newId = () => `01900000-0000-7000-8000-${String(++ids).padStart(12, "0")}`;

async function setup() {
  const identidad = testIdentidad();
  // 12:00 UTC del 20 de diciembre: las 21:00 en Kioto, el viaje ya ha empezado.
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
  const leo = await person("leo@example.test", "Leo");
  const zoe = await person("zoe@example.test", "Zoe");
  const built = buildPlan({
    title: "Kioto en 3 días",
    city: "Kioto",
    country: "JP",
    authorKind: "profile",
    authorProfileId: zoe.profileId,
  });
  await identidad.planRepository.insert(built.plan, built.versions);
  const planId = built.plan.id;
  const trip = TripSchema.parse(await (await call("POST", "/v1/viajes", ana.token, TRIP)).json());
  const base = `/v1/viajes/${trip.id}`;
  await identidad.planRepository.recordUse(planId, trip.id);
  // Leo entra en el viaje con «Solo ver».
  const link = await call("PUT", `${base}/invitaciones/enlace`, ana.token, { role: "viewer" });
  const url = InvitationSchema.parse(await link.json()).url;
  await call("POST", `/v1/invitaciones/${url.slice(url.lastIndexOf("/") + 1)}/aceptar`, leo.token);

  const photoForm = (fields: Record<string, string>) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append("width", "2048");
    form.append("height", "1536");
    form.append("image", new File([jpegOf(4096)], "foto.jpg", { type: "image/jpeg" }));
    form.append("thumb", new File([jpegOf(512)], "mini.jpg", { type: "image/jpeg" }));
    return form;
  };
  const tripPhoto = async () =>
    PhotoSchema.parse(
      await (await call("POST", `${base}/fotos`, ana.token, photoForm({ id: newId() }))).json(),
    );
  const stopId = built.versions[0]?.itinerary[0]?.stops[0]?.id ?? "";
  return { identidad, call, ana, leo, zoe, planId, stopId, trip, photoForm, tripPhoto };
}

const content = { stars: 5, tags: ["easy_to_follow"], text: "Perfecto", media: [] };

describe("comunidad in the app", () => {
  it("reads without a session, writes with one, and serves the photos without a session", async () => {
    const { call, ana, planId, trip, photoForm, tripPhoto, identidad } = await setup();
    const reviews = `/v1/planes/${planId}/resenas`;
    const empty = ReviewListSchema.parse(await (await call("GET", reviews)).json());
    expect(empty).toMatchObject({
      summary: { average: null, count: 0 },
      permission: { allowed: false, reason: "no_session" },
      reviews: [],
      nextCursor: null,
    });
    const before = ReviewListSchema.parse(await (await call("GET", reviews, ana.token)).json());
    expect(before.permission).toMatchObject({
      allowed: true,
      trip: { tripId: trip.id, startDate: "2026-12-20", endDate: "2026-12-23" },
    });

    expect((await call("POST", reviews, undefined, { ...content, tripId: trip.id })).status).toBe(
      401,
    );
    const photo = await tripPhoto();
    const uploadId = newId();
    const uploaded = await call(
      "POST",
      `${reviews}/fotos`,
      ana.token,
      photoForm({ id: uploadId, people: "blurred" }),
    );
    expect(uploaded.status).toBe(201);
    expect(await uploaded.json()).toEqual({ mediaId: uploadId });

    const created = await call("POST", reviews, ana.token, {
      ...content,
      tripId: trip.id,
      media: [
        { kind: "trip", photoId: photo.id, people: "none" },
        { kind: "upload", mediaId: uploadId },
      ],
    });
    expect(created.status).toBe(201);
    const review = ReviewSchema.parse(await created.json());
    expect(review).toMatchObject({ stars: 5, tripMonth: "2026-12", mine: true, edited: false });
    expect(review.media).toHaveLength(2);
    // Las fotos se copian: borrar la del viaje no rompe la reseña.
    expect(
      (await call("DELETE", `/v1/viajes/${trip.id}/fotos/${photo.id}`, ana.token)).status,
    ).toBe(204);
    for (const m of review.media) {
      const served = await call("GET", `/v1/resenas/${review.id}/fotos/${m.id}/main`);
      expect(served.status).toBe(200);
      expect(served.headers.get("content-type")).toBe("image/jpeg");
    }
    expect(identidad.fileStorage.keys().filter((k) => k.startsWith("reviews/pending/"))).toEqual(
      [],
    );

    const listed = ReviewListSchema.parse(await (await call("GET", reviews)).json());
    expect(listed.summary).toMatchObject({ average: 5, count: 1 });
    expect(listed.reviews.map((r) => r.id)).toEqual([review.id]);

    const again = await call("POST", reviews, ana.token, { ...content, tripId: trip.id });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: { code: "ALREADY_REVIEWED" } });

    const edited = await call("PATCH", `/v1/resenas/${review.id}`, ana.token, {
      ...content,
      stars: 3,
    });
    expect(edited.status).toBe(200);
    expect(ReviewSchema.parse(await edited.json())).toMatchObject({
      stars: 3,
      edited: true,
      media: [],
    });
    expect((await call("DELETE", `/v1/resenas/${review.id}`, ana.token)).status).toBe(204);
    expect(ReviewListSchema.parse(await (await call("GET", reviews)).json()).summary.count).toBe(0);
    expect(identidad.fileStorage.keys().filter((k) => k.startsWith("reviews/"))).toEqual([]);
  });

  it("a viewer of the trip gets 403 REVIEW_NOT_ALLOWED and sees the reason", async () => {
    const { call, leo, planId, trip } = await setup();
    const res = await call("POST", `/v1/planes/${planId}/resenas`, leo.token, {
      ...content,
      tripId: trip.id,
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "REVIEW_NOT_ALLOWED" } });
    const list = ReviewListSchema.parse(
      await (await call("GET", `/v1/planes/${planId}/resenas`, leo.token)).json(),
    );
    expect(list.permission.reason).toBe("not_traveled");
  });

  it("«Añadir a mi día» is not a use, and deleting the trip afterwards keeps the review", async () => {
    const { call, ana, leo, planId, stopId, trip } = await setup();
    const reviews = `/v1/planes/${planId}/resenas`;
    // Leo organiza su propio viaje, ya empezado, y solo añade una parada del plan a su día.
    const own = TripSchema.parse(await (await call("POST", "/v1/viajes", leo.token, TRIP)).json());
    const added = await call("POST", `/v1/planes/${planId}/paradas/${stopId}/a-mi-dia`, leo.token, {
      tripId: own.id,
      dayNumber: 1,
    });
    expect(added.status).toBe(201);
    const forLeo = ReviewListSchema.parse(await (await call("GET", reviews, leo.token)).json());
    expect(forLeo.permission).toMatchObject({ allowed: false, reason: "not_traveled" });
    const refused = await call("POST", reviews, leo.token, { ...content, tripId: own.id });
    expect(refused.status).toBe(403);

    // Ana reseña y después borra el viaje: la reseña sigue, con su copia del viaje.
    const created = await call("POST", reviews, ana.token, { ...content, tripId: trip.id });
    expect(created.status).toBe(201);
    const review = ReviewSchema.parse(await created.json());
    expect((await call("DELETE", `/v1/viajes/${trip.id}`, ana.token)).status).toBe(204);
    const after = ReviewListSchema.parse(await (await call("GET", reviews)).json());
    expect(after.summary).toMatchObject({ average: 5, count: 1 });
    expect(after.reviews).toMatchObject([{ id: review.id, tripMonth: "2026-12" }]);
  });

  it("hides and unhides creators, and the reviews of a hidden one do not show", async () => {
    const { call, ana, leo, zoe, planId, trip } = await setup();
    await call("POST", `/v1/planes/${planId}/resenas`, ana.token, { ...content, tripId: trip.id });
    expect((await call("GET", "/v1/creadores-ocultos")).status).toBe(401);
    expect((await call("PUT", `/v1/creadores-ocultos/${ana.profileId}`, leo.token)).status).toBe(
      204,
    );
    expect((await call("PUT", `/v1/creadores-ocultos/${zoe.profileId}`, leo.token)).status).toBe(
      204,
    );
    const hidden = HiddenCreatorListSchema.parse(
      await (await call("GET", "/v1/creadores-ocultos", leo.token)).json(),
    );
    expect(hidden.creators.map((c) => c.name).sort()).toEqual(["Ana", "Zoe"]);
    const forLeo = ReviewListSchema.parse(
      await (await call("GET", `/v1/planes/${planId}/resenas`, leo.token)).json(),
    );
    expect(forLeo.reviews).toEqual([]);
    expect((await call("DELETE", `/v1/creadores-ocultos/${ana.profileId}`, leo.token)).status).toBe(
      204,
    );
    const after = ReviewListSchema.parse(
      await (await call("GET", `/v1/planes/${planId}/resenas`, leo.token)).json(),
    );
    expect(after.reviews).toHaveLength(1);
  });

  it("limits publishing to 5 a minute per profile", async () => {
    const { call, leo, planId, trip } = await setup();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push(
        (
          await call("POST", `/v1/planes/${planId}/resenas`, leo.token, {
            ...content,
            tripId: trip.id,
          })
        ).status,
      );
    }
    expect(statuses).toEqual([403, 403, 403, 403, 403, 429]);
  });

  it("a photo with metadata is refused (422) and nothing stays", async () => {
    const { call, ana, planId, identidad } = await setup();
    const form = new FormData();
    form.append("id", newId());
    form.append("people", "none");
    form.append("width", "10");
    form.append("height", "10");
    const exif = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00,
      0x02,
    ]);
    form.append("image", new File([exif], "foto.jpg", { type: "image/jpeg" }));
    form.append("thumb", new File([jpegOf(100)], "mini.jpg", { type: "image/jpeg" }));
    const res = await call("POST", `/v1/planes/${planId}/resenas/fotos`, ana.token, form);
    expect(res.status).toBe(422);
    expect(identidad.fileStorage.keys().filter((k) => k.startsWith("reviews/"))).toEqual([]);
  });
});
