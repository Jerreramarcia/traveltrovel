import {
  DraftSchema,
  InvitationSchema,
  MyPlanSchema,
  PhotoSchema,
  PlanSchema,
  TripSchema,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const PLACE = (name: string, lat: number) => ({
  name,
  address: "Portugal",
  lat,
  lng: -9.14,
  source: "search",
  ref: null,
});
const TRIP = {
  name: "Lisboa en grupo",
  destination: PLACE("Lisboa", 38.72),
  startDate: "2027-03-10",
  endDate: "2027-03-13",
  currency: "EUR",
};
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02];
const EXIF_HEAD = [
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02,
];
const jpegOf = (size: number, head = JPEG_HEAD) => {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return bytes;
};

let ids = 0;
const newId = () => `01900000-0000-7000-8000-${String(++ids).padStart(12, "0")}`;

async function setup() {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse("2026-12-20T12:00:00Z");
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    ...identidad,
    now: () => identidad.clock.now,
  });
  const call = async (
    method: string,
    path: string,
    token?: string,
    body?: unknown,
    extra: Record<string, string> = {},
  ) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...extra,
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
    return { token: session.value.accessToken };
  }
  const ana = await person("ana@example.test", "Ana");
  const tom = await person("tom@example.test", "Tom");
  const zed = await person("zed@example.test", "Zed");

  const trip = TripSchema.parse(await (await call("POST", "/v1/viajes", ana.token, TRIP)).json());
  const base = `/v1/viajes/${trip.id}`;
  // Notas con un localizador y un gasto: nada de esto debe llegar a un borrador.
  const added = await call("POST", `${base}/paradas`, ana.token, {
    place: PLACE("Miradouro da Graça", 38.72),
    dayNumber: 1,
    startTime: "09:30",
    durationMinutes: 45,
    estimatedCost: { amountMinor: 0, currency: "EUR" },
    notes: "Localizador de la reserva: LOC-9XZ4",
  });
  expect(added.status).toBe(201);
  await call("POST", `${base}/paradas`, ana.token, {
    place: PLACE("Tasca do Gordo", 38.71),
    dayNumber: 1,
    startTime: "13:00",
    durationMinutes: 90,
    estimatedCost: { amountMinor: 2500, currency: "EUR" },
    notes: null,
  });
  const link = await call("PUT", `${base}/invitaciones/enlace`, ana.token, { role: "traveler" });
  const url = InvitationSchema.parse(await link.json()).url;
  await call("POST", `/v1/invitaciones/${url.slice(url.lastIndexOf("/") + 1)}/aceptar`, tom.token);

  const uploadTripPhoto = async (who: { token: string }) => {
    const stop = TripSchema.parse(await (await call("GET", base, ana.token)).json()).days.flatMap(
      (d) => d.stops,
    )[0];
    const form = new FormData();
    form.append("id", newId());
    form.append("takenAt", "2027-03-10T09:40");
    form.append("dayNumber", "1");
    form.append("stopId", stop?.id ?? "");
    form.append("width", "2048");
    form.append("height", "1536");
    form.append("image", new File([jpegOf(4096)], "foto.jpg", { type: "image/jpeg" }));
    form.append("thumb", new File([jpegOf(512)], "mini.jpg", { type: "image/jpeg" }));
    const res = await call("POST", `${base}/fotos`, who.token, form);
    expect(res.status).toBe(201);
    return PhotoSchema.parse(await res.json());
  };

  const create = async (who = ana) => {
    const res = await call("POST", "/v1/mis-planes", who.token, { tripId: trip.id });
    expect(res.status).toBe(201);
    return DraftSchema.parse(await res.json());
  };
  /** Pone lo que falta del paso 2 y guarda; `selection` es lo elegido en el paso 3. */
  const fill = async (draft: ReturnType<typeof DraftSchema.parse>, selection: unknown[] = []) => {
    const rest = draft;
    const res = await call("PUT", `/v1/mis-planes/${draft.planId}/borrador`, ana.token, {
      ...rest,
      details: {
        ...rest.details,
        summary: "Tres días entre miradores, tascas y tranvías antiguos.",
        categories: ["cultura"],
        tips: ["Lleva calzado cómodo.", "Compra el bono de transporte.", "Madruga."],
      },
      itinerary: rest.itinerary.map((d) => ({
        ...d,
        stops: d.stops.map((s) => ({ ...s, kind: "mirador" })),
      })),
      selection,
    });
    return res;
  };
  const submit = (planId: string, who = ana, confirmed = true) =>
    call("POST", `/v1/mis-planes/${planId}/enviar`, who.token, { confirmed });
  const errorOf = async (res: Response) =>
    (await res.json<{ error: { code: string; details?: Record<string, unknown> } }>()).error;

  return {
    call,
    identidad,
    ana,
    tom,
    zed,
    trip,
    base,
    create,
    fill,
    submit,
    errorOf,
    uploadTripPhoto,
    storage: identidad.fileStorage,
    plans: identidad.planRepository,
    search: identidad.searchIndex,
  };
}

describe("lo que pide la app para publicar", () => {
  it("la lista dice de qué viaje sale cada plan", async () => {
    const { call, ana, trip, create } = await setup();
    await create();
    const list = await (
      await call("GET", "/v1/mis-planes", ana.token)
    ).json<{
      plans: unknown[];
    }>();
    expect(MyPlanSchema.parse(list.plans[0]).sourceTripId).toBe(trip.id);
  });

  it("el presupuesto: gasto por persona y día del viaje, solo para su autor", async () => {
    const { call, ana, tom, create } = await setup();
    const draft = await create();
    const path = `/v1/mis-planes/${draft.planId}/borrador/presupuesto`;
    expect((await call("GET", path)).status).toBe(401);
    expect((await call("GET", path, tom.token)).status).toBe(404);
    const mine = await call("GET", path, ana.token);
    expect(mine.status).toBe(200);
    // El viaje de la prueba no tiene gastos apuntados.
    expect(await mine.json()).toEqual({ perPersonPerDayEur: null });
  });
});

describe("borrador desde un viaje", () => {
  it("sin sesión 401; un viaje ajeno 404; uno que no organizo 403; sin paradas 422; con plan 409", async () => {
    const { call, ana, tom, zed, trip, create, errorOf } = await setup();
    expect((await call("POST", "/v1/mis-planes", undefined, { tripId: trip.id })).status).toBe(401);
    expect((await call("GET", "/v1/mis-planes/x/borrador")).status).toBe(401);
    expect((await call("POST", "/v1/mis-planes", zed.token, { tripId: trip.id })).status).toBe(404);
    expect((await call("POST", "/v1/mis-planes", tom.token, { tripId: trip.id })).status).toBe(403);

    const empty = TripSchema.parse(
      await (await call("POST", "/v1/viajes", ana.token, { ...TRIP, name: "Vacío" })).json(),
    );
    const none = await call("POST", "/v1/mis-planes", ana.token, { tripId: empty.id });
    expect(none.status).toBe(422);
    expect(await errorOf(none)).toMatchObject({ code: "PLAN_NOT_SUBMITTABLE" });

    const draft = await create();
    const again = await call("POST", "/v1/mis-planes", ana.token, { tripId: trip.id });
    expect(again.status).toBe(409);
    expect(await errorOf(again)).toMatchObject({
      code: "PLAN_ALREADY_EXISTS",
      details: { planId: draft.planId },
    });
  });

  it("la vista nunca lleva localizadores, gastos sueltos ni nombres del grupo", async () => {
    const { call, ana, tom, base, trip, create } = await setup();
    // Un gasto suelto del grupo, con su descripción.
    const expense = await call("POST", `${base}/gastos`, tom.token, {
      id: newId(),
      description: "Cena secreta de Tom",
      category: "food",
      amount: { amountMinor: 8000, currency: "EUR" },
      spentAt: "2027-03-10T20:00:00Z",
      paidBy: "x",
      stopId: null,
      split: { mode: "equal", participantIds: [] },
    });
    expect(expense.status).toBeLessThan(500);
    const draft = await create();
    const text = JSON.stringify(draft);
    for (const secret of ["LOC-9XZ4", "Localizador", "Cena secreta", "Tom", "Ana", trip.id]) {
      expect(text).not.toContain(secret);
    }
    expect(draft.itinerary).toHaveLength(1);
    expect(draft.itinerary[0]?.stops.map((s) => [s.name, s.priceLevel, s.time])).toEqual([
      ["Miradouro da Graça", "gratis", "09:30"],
      ["Tasca do Gordo", "€€", "13:00"],
    ]);
    const got = await call("GET", `/v1/mis-planes/${draft.planId}/borrador`, ana.token);
    expect(JSON.stringify(await got.json())).not.toContain("LOC-9XZ4");
  });

  it("otra persona, aunque esté en el viaje, no ve el borrador: 404", async () => {
    const { call, tom, zed, create } = await setup();
    const draft = await create();
    for (const who of [tom, zed]) {
      expect((await call("GET", `/v1/mis-planes/${draft.planId}/borrador`, who.token)).status).toBe(
        404,
      );
      expect(
        (
          await call("POST", `/v1/mis-planes/${draft.planId}/enviar`, who.token, {
            confirmed: true,
          })
        ).status,
      ).toBe(404);
      expect((await call("DELETE", `/v1/mis-planes/${draft.planId}`, who.token)).status).toBe(404);
    }
    // Ni el plan ni sus medios son públicos.
    expect((await call("GET", `/v1/planes/${draft.planId}`)).status).toBe(404);
  });

  it("cambiar el viaje no cambia el borrador y recargar lo rehace", async () => {
    const { call, ana, base, create } = await setup();
    const draft = await create();
    const day = TripSchema.parse(await (await call("GET", base, ana.token)).json()).days[0];
    const stop = day?.stops[0];
    await call("PATCH", `${base}/paradas/${stop?.id ?? ""}`, ana.token, {
      place: PLACE("Otro sitio", 38.7),
    });
    const same = DraftSchema.parse(
      await (await call("GET", `/v1/mis-planes/${draft.planId}/borrador`, ana.token)).json(),
    );
    expect(same).toEqual(draft);
    const reloaded = await call(
      "POST",
      `/v1/mis-planes/${draft.planId}/borrador/recargar`,
      ana.token,
    );
    expect(reloaded.status).toBe(200);
    const view = DraftSchema.parse(await reloaded.json());
    expect(view.itinerary[0]?.stops.map((s) => s.name)).toContain("Otro sitio");
    expect(view.itinerary[0]?.stops[0]?.id).toBe(draft.itinerary[0]?.stops[0]?.id);
  });
});

describe("borrador desde dos dispositivos (If-Match)", () => {
  it("guarda con el updatedAt que tiene; con uno viejo da 412 PRECONDITION_FAILED y no toca nada", async () => {
    const { call, identidad, ana, create, errorOf } = await setup();
    const draft = await create();
    expect(draft.updatedAt).toBe("2026-12-20T12:00:00.000Z");
    const path = `/v1/mis-planes/${draft.planId}/borrador`;
    const put = (title: string, ifMatch?: string) =>
      call(
        "PUT",
        path,
        ana.token,
        { ...draft, details: { ...draft.details, title } },
        ifMatch === undefined ? {} : { "if-match": ifMatch },
      );
    identidad.clock.now += 1000;
    const first = await put("Desde el móvil", draft.updatedAt);
    expect(first.status).toBe(200);
    const saved = DraftSchema.parse(await first.json());
    expect(saved.updatedAt).toBe("2026-12-20T12:00:01.000Z");

    // El otro dispositivo aún tiene el borrador de antes.
    const stale = await put("Desde la tableta", draft.updatedAt);
    expect(stale.status).toBe(412);
    expect(await errorOf(stale)).toMatchObject({ code: "PRECONDITION_FAILED" });
    const now = DraftSchema.parse(await (await call("GET", path, ana.token)).json());
    expect(now.details.title).toBe("Desde el móvil");

    // Sin la cabecera (la app de antes), guarda como siempre.
    expect((await put("Sin cabecera")).status).toBe(200);
  });

  it("guarda summaryTouched y categoriesTouched; si no llegan, conserva lo que había", async () => {
    const { call, ana, create } = await setup();
    const draft = await create();
    expect(draft).toMatchObject({ summaryTouched: false, categoriesTouched: false });
    const path = `/v1/mis-planes/${draft.planId}/borrador`;
    const touched = await call("PUT", path, ana.token, {
      ...draft,
      details: { ...draft.details, summary: "", categories: [] },
      summaryTouched: true,
      categoriesTouched: true,
    });
    expect(DraftSchema.parse(await touched.json())).toMatchObject({
      summaryTouched: true,
      categoriesTouched: true,
    });
    // Una app de antes no manda las marcas: se quedan como estaban.
    const old: Partial<typeof draft> = { ...draft };
    delete old.summaryTouched;
    delete old.categoriesTouched;
    await call("PUT", path, ana.token, old);
    expect(DraftSchema.parse(await (await call("GET", path, ana.token)).json())).toMatchObject({
      summaryTouched: true,
      categoriesTouched: true,
    });
  });
});

describe("enviar a revisión", () => {
  it("sin la casilla o sin categoría 422 con missing; sin fotos se envía y queda en revisión", async () => {
    const { call, ana, create, fill, submit, errorOf } = await setup();
    const draft = await create();
    const early = await submit(draft.planId);
    expect(early.status).toBe(422);
    expect((await errorOf(early)).details?.missing).toEqual(
      expect.arrayContaining(["summary", "categories"]),
    );
    expect((await fill(draft)).status).toBe(200);
    const unchecked = await submit(draft.planId, ana, false);
    expect(unchecked.status).toBe(422);
    expect((await errorOf(unchecked)).details).toEqual({ missing: ["confirmed"] });

    const sent = await submit(draft.planId);
    expect(sent.status).toBe(200);
    expect(MyPlanSchema.parse(await sent.json())).toMatchObject({
      status: "in_review",
      cover: null,
    });
    // En revisión no se edita y sigue sin ser público.
    expect((await fill(draft)).status).toBe(409);
    expect((await submit(draft.planId)).status).toBe(409);
    expect((await call("GET", `/v1/planes/${draft.planId}`)).status).toBe(404);
  });

  it("copia a R2 la foto de otra persona del grupo y no toca la del viaje", async () => {
    const { call, tom, base, create, fill, submit, storage, plans } = await setup();
    const draft = await create();
    // La foto la sube Tom.
    const stopId = draft.itinerary[0]?.stops[0]?.id ?? "";
    const form = new FormData();
    form.append("id", newId());
    form.append("takenAt", "2027-03-10T09:40");
    form.append("dayNumber", "1");
    form.append("width", "2048");
    form.append("height", "1536");
    form.append("image", new File([jpegOf(4096)], "foto.jpg", { type: "image/jpeg" }));
    form.append("thumb", new File([jpegOf(512)], "mini.jpg", { type: "image/jpeg" }));
    const up = PhotoSchema.parse(
      await (await call("POST", `${base}/fotos`, tom.token, form)).json(),
    );
    const tripKeys = storage.keys().length;
    expect(
      (
        await fill(draft, [
          { stopId, source: { kind: "trip", mediaId: up.id }, position: 0, people: "none" },
        ])
      ).status,
    ).toBe(200);
    const sent = await submit(draft.planId);
    expect(sent.status).toBe(200);
    expect(MyPlanSchema.parse(await sent.json()).cover).toMatchObject({ kind: "photo", stopId });
    const planKeys = storage.keys().filter((k) => k.startsWith(`plans/${draft.planId}/1/`));
    expect(planKeys).toHaveLength(2);
    expect(storage.keys()).toHaveLength(tripKeys + 2);
    expect((await plans.getVersion(draft.planId, 1))?.state).toBe("in_review");
  });

  it("foto del viaje borrada antes de enviar: 409 PLAN_MEDIA_MISSING, estado igual y nada en R2", async () => {
    const { call, tom, base, create, fill, submit, storage, plans, errorOf } = await setup();
    const draft = await create();
    const stopId = draft.itinerary[0]?.stops[0]?.id ?? "";
    const form = new FormData();
    form.append("id", newId());
    form.append("takenAt", "2027-03-10T09:40");
    form.append("dayNumber", "1");
    form.append("width", "2048");
    form.append("height", "1536");
    form.append("image", new File([jpegOf(4096)], "foto.jpg", { type: "image/jpeg" }));
    form.append("thumb", new File([jpegOf(512)], "mini.jpg", { type: "image/jpeg" }));
    const up = PhotoSchema.parse(
      await (await call("POST", `${base}/fotos`, tom.token, form)).json(),
    );
    await fill(draft, [
      { stopId, source: { kind: "trip", mediaId: up.id }, position: 0, people: "none" },
    ]);
    expect((await call("DELETE", `${base}/fotos/${up.id}`, tom.token)).status).toBe(204);

    const res = await submit(draft.planId);
    expect(res.status).toBe(409);
    expect(await errorOf(res)).toMatchObject({
      code: "PLAN_MEDIA_MISSING",
      details: { mediaIds: [up.id] },
    });
    expect((await plans.findById(draft.planId))?.status).toBe("draft");
    expect(await plans.getVersion(draft.planId, 1)).toBeNull();
    expect(storage.keys().filter((k) => k.startsWith("plans/"))).toEqual([]);
  });

  it("una foto de un recuerdo privado ajeno no se puede elegir: 404", async () => {
    const { call, tom, base, create, fill } = await setup();
    const draft = await create();
    const stopId = draft.itinerary[0]?.stops[0]?.id ?? "";
    const memoryId = newId();
    const memory = await call("POST", `${base}/recuerdos`, tom.token, {
      id: memoryId,
      note: "Mío",
      dayNumber: 1,
      stopId: null,
      visibility: "private",
    });
    expect(memory.status).toBe(201);
    const form = new FormData();
    form.append("id", newId());
    form.append("takenAt", "2027-03-10T09:40");
    form.append("dayNumber", "1");
    form.append("memoryId", memoryId);
    form.append("width", "2048");
    form.append("height", "1536");
    form.append("image", new File([jpegOf(4096)], "foto.jpg", { type: "image/jpeg" }));
    form.append("thumb", new File([jpegOf(512)], "mini.jpg", { type: "image/jpeg" }));
    const up = PhotoSchema.parse(
      await (await call("POST", `${base}/fotos`, tom.token, form)).json(),
    );
    const res = await fill(draft, [
      { stopId, source: { kind: "trip", mediaId: up.id }, position: 0, people: "none" },
    ]);
    expect(res.status).toBe(404);
  });
});

describe("foto difuminada", () => {
  const photoForm = (stopId: string, image = jpegOf(2048), thumb = jpegOf(256)) => {
    const form = new FormData();
    form.append("id", newId());
    form.append("stopId", stopId);
    form.append("width", "800");
    form.append("height", "600");
    form.append("image", new File([image], "d.jpg", { type: "image/jpeg" }));
    form.append("thumb", new File([thumb], "m.jpg", { type: "image/jpeg" }));
    return form;
  };

  it("se sube sin metadatos a la parada, se elige y se envía con el plan", async () => {
    const { call, ana, create, fill, submit, storage, errorOf } = await setup();
    const draft = await create();
    const stopId = draft.itinerary[0]?.stops[0]?.id ?? "";
    const bad = await call(
      "POST",
      `/v1/mis-planes/${draft.planId}/borrador/fotos`,
      ana.token,
      photoForm(stopId, jpegOf(2048, EXIF_HEAD)),
    );
    expect(bad.status).toBe(422);
    expect((await errorOf(bad)).code).toBe("PHOTO_HAS_METADATA");
    expect(storage.keys()).toEqual([]);

    const res = await call(
      "POST",
      `/v1/mis-planes/${draft.planId}/borrador/fotos`,
      ana.token,
      photoForm(stopId),
    );
    expect(res.status).toBe(201);
    const { mediaId } = await res.json<{ mediaId: string }>();
    expect(
      storage.keys().filter((k) => k.startsWith(`plans/${draft.planId}/1/${mediaId}`)),
    ).toHaveLength(2);
    await fill(draft, [
      { stopId, source: { kind: "plan", mediaId }, position: 0, people: "blurred" },
    ]);
    const sent = await submit(draft.planId);
    expect(MyPlanSchema.parse(await sent.json()).cover?.id).toBe(mediaId);
  });

  it("usa el id del cliente: repetirla igual devuelve la misma sin crear otra; con otra cosa, 409", async () => {
    const { call, ana, create, storage, errorOf } = await setup();
    const draft = await create();
    const stopId = draft.itinerary[0]?.stops[0]?.id ?? "";
    const path = `/v1/mis-planes/${draft.planId}/borrador/fotos`;
    const form = photoForm(stopId);
    const id = form.get("id") as string;
    const first = await call("POST", path, ana.token, form);
    expect(first.status).toBe(201);
    expect(await first.json()).toEqual({ mediaId: id });
    const again = await call("POST", path, ana.token, photoForm(stopId));
    expect(again.status).toBe(201);
    const retry = photoForm(stopId);
    retry.set("id", id);
    const replayed = await call("POST", path, ana.token, retry);
    expect(replayed.status).toBe(201);
    expect(await replayed.json()).toEqual({ mediaId: id });
    expect(storage.keys().filter((k) => k.includes(id))).toHaveLength(2);
    const other = photoForm(stopId, jpegOf(4096));
    other.set("id", id);
    const conflict = await call("POST", path, ana.token, other);
    expect(conflict.status).toBe(409);
    expect((await errorOf(conflict)).code).toBe("ID_CONFLICT");
  });

  it("otra persona 404 y sin sesión 401", async () => {
    const { call, tom, create } = await setup();
    const draft = await create();
    const stopId = draft.itinerary[0]?.stops[0]?.id ?? "";
    const path = `/v1/mis-planes/${draft.planId}/borrador/fotos`;
    expect((await call("POST", path, tom.token, photoForm(stopId))).status).toBe(404);
    expect((await call("POST", path, undefined, photoForm(stopId))).status).toBe(401);
  });
});

describe("plan publicado: versión nueva, ocultar y mostrar", () => {
  /** Envía y aprueba a mano (la revisión es de la tarea 7): deja el plan publicado con su versión 1. */
  async function published() {
    const ctx = await setup();
    const draft = await ctx.create();
    await ctx.fill(draft);
    await ctx.submit(draft.planId);
    const plan = await ctx.plans.findById(draft.planId);
    const version = await ctx.plans.getVersion(draft.planId, 1);
    if (!plan || !version) throw new Error("sin plan");
    await ctx.plans.update({ ...plan, status: "published", publishedVersion: 1 });
    await ctx.plans.putVersion({ ...version, state: "published", publishedAt: new Date() });
    return { ...ctx, planId: draft.planId };
  }

  it("nueva-version crea la 2 como borrador y la 1 sigue pública hasta aprobar la nueva", async () => {
    const { call, ana, planId, errorOf } = await published();
    const res = await call("POST", `/v1/mis-planes/${planId}/nueva-version`, ana.token);
    expect(res.status).toBe(201);
    const next = DraftSchema.parse(await res.json());
    expect(next).toMatchObject({ planId, version: 2 });
    // La parada del viaje de cada una: la ve su autor en el borrador, nunca la ficha pública.
    expect(next.itinerary[0]?.stops[0]?.sourceStopId).toEqual(expect.any(String));
    const shown = await (await call("GET", `/v1/planes/${planId}`)).text();
    expect(shown).not.toContain("sourceStopId");
    const pub = PlanSchema.parse(JSON.parse(shown));
    expect(pub).toMatchObject({ version: 1, title: "Lisboa en grupo" });
    const again = await call("POST", `/v1/mis-planes/${planId}/nueva-version`, ana.token);
    expect(again.status).toBe(409);
    expect((await errorOf(again)).code).toBe("ID_CONFLICT");
  });

  it("ocultar lo quita de Descubrir y de la ficha pública; mostrar lo devuelve; no se borra", async () => {
    const { call, ana, planId, search, plans } = await published();
    const { reindexPlan } = await import("../application/reindex.js");
    await reindexPlan({ plans, search }, planId);
    const ids = async () =>
      (await (await call("GET", "/v1/planes")).json<{ plans: { id: string }[] }>()).plans.map(
        (p) => p.id,
      );
    expect(await ids()).toContain(planId);
    const hidden = await call("POST", `/v1/mis-planes/${planId}/ocultar`, ana.token);
    expect(MyPlanSchema.parse(await hidden.json()).status).toBe("hidden");
    expect(await ids()).not.toContain(planId);
    expect((await call("GET", `/v1/planes/${planId}`)).status).toBe(404);
    expect(
      PlanSchema.parse(await (await call("GET", `/v1/planes/${planId}`, ana.token)).json())
        .hiddenByAuthor,
    ).toBe(true);
    const shown = await call("POST", `/v1/mis-planes/${planId}/mostrar`, ana.token);
    expect(MyPlanSchema.parse(await shown.json()).status).toBe("published");
    expect(await ids()).toContain(planId);
    expect((await call("DELETE", `/v1/mis-planes/${planId}`, ana.token)).status).toBe(409);
  });

  it("un borrador que nunca se publicó se borra (204) y el viaje puede volver a hacer uno", async () => {
    const { call, ana, create, storage } = await setup();
    const draft = await create();
    expect((await call("DELETE", `/v1/mis-planes/${draft.planId}`, ana.token)).status).toBe(204);
    expect((await call("GET", `/v1/mis-planes/${draft.planId}/borrador`, ana.token)).status).toBe(
      404,
    );
    expect(storage.keys()).toEqual([]);
    expect((await create()).planId).not.toBe(draft.planId);
  });
});
