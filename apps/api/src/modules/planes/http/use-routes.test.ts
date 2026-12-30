import { PlanSchema, TripSchema, UsePlanOptionsSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import { buildPlan, nextVersion } from "../testing/fixtures.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const LISBOA = {
  name: "Lisboa",
  address: "Portugal",
  lat: 38.7223,
  lng: -9.1393,
  source: "search",
  ref: null,
} as const;
const MADRID = { ...LISBOA, name: "Madrid", lat: 40.4168, lng: -3.7038 };

function setup() {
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
  const call = (
    method: string,
    path: string,
    token?: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: {
          "cf-connecting-ip": "203.0.113.7",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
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
  /** Un viaje con `days` días desde el 10 de marzo de 2027. */
  async function trip(
    token: string,
    days: number,
    destination: typeof LISBOA | typeof MADRID = LISBOA,
  ) {
    const res = await call("POST", "/v1/viajes", token, {
      name: `Viaje de ${String(days)} días`,
      destination,
      startDate: "2027-03-10",
      endDate: `2027-03-${String(9 + days)}`,
    });
    return TripSchema.parse(await res.json());
  }
  /** Un plan publicado de la app con `days` días (el primero con tres paradas). */
  async function published(days: number, extra: Partial<Parameters<typeof buildPlan>[0]> = {}) {
    const built = buildPlan({ title: "Lisboa clásica", city: "Lisboa", days, ...extra });
    await identidad.planRepository.insert(built.plan, built.versions);
    return { plan: built.plan, version: built.versions[0] };
  }
  return { call, person, trip, published, identidad };
}

describe("usar un plan", () => {
  it("un plan de 4 días en un viaje de 3 da 422 PLAN_DOES_NOT_FIT y no crea nada", async () => {
    const { call, person, trip, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan } = await published(4);
    const t = await trip(ana.token, 3);
    const res = await call("POST", `/v1/planes/${plan.id}/usar`, ana.token, {
      trip: { tripId: t.id },
      startDay: 1,
    });
    expect(res.status).toBe(422);
    expect((await res.json<{ error: { code: string } }>()).error.code).toBe("PLAN_DOES_NOT_FIT");
    const after = TripSchema.parse(
      await (await call("GET", `/v1/viajes/${t.id}`, ana.token)).json(),
    );
    expect(after.stopCount).toBe(0);
    expect(after.plan).toBeNull();
  });

  it("desde el día 3 de un viaje de 5 no cabe; desde el 2 crea las paradas en los días 2 a 5 detrás de las que había", async () => {
    const { call, person, trip, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan, version } = await published(4);
    const t = await trip(ana.token, 5);
    await call("POST", `/v1/viajes/${t.id}/paradas`, ana.token, {
      place: LISBOA,
      dayNumber: 2,
      notes: "Ya estaba",
    });
    const url = `/v1/planes/${plan.id}/usar`;
    const late = await call("POST", url, ana.token, { trip: { tripId: t.id }, startDay: 3 });
    expect(late.status).toBe(422);
    expect(
      TripSchema.parse(await (await call("GET", `/v1/viajes/${t.id}`, ana.token)).json()).stopCount,
    ).toBe(1);

    const ok = await call("POST", url, ana.token, { trip: { tripId: t.id }, startDay: 2 });
    expect(ok.status).toBe(201);
    expect(await ok.json()).toEqual({ tripId: t.id });
    const after = TripSchema.parse(
      await (await call("GET", `/v1/viajes/${t.id}`, ana.token)).json(),
    );
    expect(after.days.map((d) => d.stops.length)).toEqual([0, 4, 1, 1, 1]);
    const day2 = after.days[1]?.stops ?? [];
    expect(day2[0]?.notes).toBe("Ya estaba");
    expect(day2[0]?.sourcePlan).toBeNull();
    const first = version?.itinerary[0]?.stops[0];
    expect(day2[1]).toMatchObject({
      startTime: first?.time,
      durationMinutes: first?.durationMinutes,
      sourcePlan: { planId: plan.id, version: 1, stopId: first?.id },
    });
    expect(day2[1]?.notes).toContain(first?.whatToDo);
    expect(day2[1]?.notes).toContain(first?.tip);
    expect(day2[1]?.notes).toContain("5 min");
    // La nota del tramo llega a la parada creada; donde no hay, null.
    expect(day2[1]?.travelNote).toBe(first?.travelToNext?.note);
    expect(day2[0]?.travelNote).toBeNull();
    expect(after.plan).toEqual({
      planId: plan.id,
      title: "Lisboa clásica",
      authorName: "TravelTrovel",
    });
  });

  it("«Nuevo viaje» con fecha de llegada crea el viaje con los días del plan; usarlo dos veces en un viaje suma un solo uso", async () => {
    const { call, person, trip, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan } = await published(3);
    const created = await call("POST", `/v1/planes/${plan.id}/usar`, ana.token, {
      trip: { arrivalDate: "2027-05-01" },
      startDay: 1,
    });
    expect(created.status).toBe(201);
    const { tripId } = await created.json<{ tripId: string }>();
    const made = TripSchema.parse(
      await (await call("GET", `/v1/viajes/${tripId}`, ana.token)).json(),
    );
    expect(made).toMatchObject({
      startDate: "2027-05-01",
      endDate: "2027-05-03",
      dayCount: 3,
      stopCount: 5,
      myRole: "organizer",
      timeZone: "Europe/Lisbon",
    });
    expect(made.destination.name).toBe("Lisboa");

    const uses = async () =>
      PlanSchema.parse(await (await call("GET", `/v1/planes/${plan.id}`)).json()).uses;
    expect(await uses()).toBe(1);
    const again = await call("POST", `/v1/planes/${plan.id}/usar`, ana.token, {
      trip: { tripId },
      startDay: 1,
    });
    // Ya hay un plan entero en esos días: sigue cabiendo (se suma detrás) pero no cuenta otro uso.
    expect(again.status).toBe(201);
    expect(await uses()).toBe(1);
    const other = await trip(ana.token, 3);
    await call("POST", `/v1/planes/${plan.id}/usar`, ana.token, {
      trip: { tripId: other.id },
      startDay: 1,
    });
    expect(await uses()).toBe(2);
  });

  it("quien no es miembro del viaje recibe 404; sin sesión, 401; un plan sin publicar, 404", async () => {
    const { call, person, trip, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const bea = await person("bea@example.test", "Bea");
    const { plan } = await published(2);
    const t = await trip(ana.token, 3);
    const body = { trip: { tripId: t.id }, startDay: 1 };
    expect((await call("POST", `/v1/planes/${plan.id}/usar`, bea.token, body)).status).toBe(404);
    expect((await call("POST", `/v1/planes/${plan.id}/usar`, undefined, body)).status).toBe(401);
    const { plan: draft } = await published(2, {
      title: "Borrador",
      city: "Roma",
      status: "draft",
    });
    expect((await call("POST", `/v1/planes/${draft.id}/usar`, ana.token, body)).status).toBe(404);
  });

  it("las opciones dan los días donde cabe y avisan si el destino es otro", async () => {
    const { call, person, trip, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan } = await published(4);
    const lisboa = await trip(ana.token, 5);
    const madrid = await trip(ana.token, 3, MADRID);
    await call("POST", `/v1/viajes/${madrid.id}/paradas`, ana.token, {
      place: MADRID,
      dayNumber: 1,
    });
    const res = await call("GET", `/v1/planes/${plan.id}/usar/opciones`, ana.token);
    const options = UsePlanOptionsSchema.parse(await res.json());
    const byId = new Map(options.trips.map((t) => [t.tripId, t]));
    expect(byId.get(lisboa.id)).toMatchObject({
      days: 5,
      startDays: [1, 2],
      destinationMismatch: false,
    });
    expect(byId.get(madrid.id)).toMatchObject({
      days: 3,
      startDays: [],
      destinationMismatch: true,
    });
  });
});

describe("si apuntar el uso falla", () => {
  it("la petición sigue siendo 201 y las paradas quedan (un reintento no las duplica)", async () => {
    const { call, person, trip, published, identidad } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan } = await published(2);
    const t = await trip(ana.token, 3);
    identidad.planRepository.recordUse = () => Promise.reject(new Error("base caída"));
    const res = await call("POST", `/v1/planes/${plan.id}/usar`, ana.token, {
      trip: { tripId: t.id },
      startDay: 1,
    });
    expect(res.status).toBe(201);
    const after = TripSchema.parse(
      await (await call("GET", `/v1/viajes/${t.id}`, ana.token)).json(),
    );
    expect(after.stopCount).toBe(4);
  });
});

describe("linaje de las paradas", () => {
  it("las paradas copiadas guardan el linaje de la parada (el mismo en todas las versiones) y «Añadir a mi día» lo acepta", async () => {
    const { call, person, trip, identidad } = setup();
    const ana = await person("ana@example.test", "Ana");
    const built = buildPlan({ title: "Lisboa clásica", city: "Lisboa", days: 2 });
    const v1 = built.versions[0] as (typeof built.versions)[0];
    // La versión 2 publicada: paradas nuevas que vienen de las de la 1.
    const v2 = nextVersion(v1, { state: "published", publishedAt: v1.publishedAt });
    v2.itinerary.forEach((d, i) => {
      d.stops.forEach((st, j) => {
        st.originStopId = v1.itinerary[i]?.stops[j]?.id ?? null;
      });
    });
    await identidad.planRepository.insert(
      { ...built.plan, publishedVersion: 2, currentVersion: 2 },
      [v1, v2],
    );
    const t = await trip(ana.token, 2);
    const res = await call("POST", `/v1/planes/${built.plan.id}/usar`, ana.token, {
      trip: { tripId: t.id },
      startDay: 1,
    });
    expect(res.status).toBe(201);
    const after = TripSchema.parse(
      await (await call("GET", `/v1/viajes/${t.id}`, ana.token)).json(),
    );
    expect(after.days[0]?.stops[0]?.sourcePlan).toMatchObject({
      planId: built.plan.id,
      version: 2,
      stopId: v1.itinerary[0]?.stops[0]?.id,
    });
    // La ficha dice el linaje de cada parada.
    const view = PlanSchema.parse(await (await call("GET", `/v1/planes/${built.plan.id}`)).json());
    expect(view.itinerary[0]?.stops[0]).toMatchObject({
      id: v2.itinerary[0]?.stops[0]?.id,
      originStopId: v1.itinerary[0]?.stops[0]?.id,
    });
    // «Añadir a mi día» con el id de la parada de la versión 1 (una ficha guardada sin red).
    const old = `/v1/planes/${built.plan.id}/paradas/${v1.itinerary[1]?.stops[0]?.id ?? ""}/a-mi-dia`;
    expect((await call("POST", old, ana.token, { tripId: t.id, dayNumber: 2 })).status).toBe(201);
  });
});

describe("«Añadir a mi día»", () => {
  it("copia la parada al final del día con su sourcePlan, sin contar como uso ni cambiar el plan del viaje", async () => {
    const { call, person, trip, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan, version } = await published(2);
    const t = await trip(ana.token, 2);
    const stop = version?.itinerary[1]?.stops[0];
    const url = `/v1/planes/${plan.id}/paradas/${stop?.id ?? ""}/a-mi-dia`;
    expect((await call("POST", url, ana.token, { tripId: t.id, dayNumber: 3 })).status).toBe(400);
    const res = await call("POST", url, ana.token, { tripId: t.id, dayNumber: 2 });
    expect(res.status).toBe(201);
    const after = TripSchema.parse(
      await (await call("GET", `/v1/viajes/${t.id}`, ana.token)).json(),
    );
    expect(after.days[1]?.stops[0]).toMatchObject({
      place: { name: stop?.name },
      sourcePlan: { planId: plan.id, stopId: stop?.id },
    });
    expect(after.plan).toBeNull();
    // La nota del tramo es de la secuencia del plan: la parada suelta llega sin ella.
    const first = version?.itinerary[0]?.stops[0];
    expect(first?.travelToNext?.note).toBeTruthy();
    const alone = `/v1/planes/${plan.id}/paradas/${first?.id ?? ""}/a-mi-dia`;
    expect((await call("POST", alone, ana.token, { tripId: t.id, dayNumber: 1 })).status).toBe(201);
    const noted = TripSchema.parse(
      await (await call("GET", `/v1/viajes/${t.id}`, ana.token)).json(),
    );
    expect(noted.days[0]?.stops[0]?.travelNote).toBeNull();
    // Ni la línea de cómo seguir a la siguiente, que también es de la secuencia.
    expect(noted.days[0]?.stops[0]?.notes).not.toContain("Después:");
    expect(noted.days[0]?.stops[0]?.notes).toContain(first?.whatToDo);
    expect(PlanSchema.parse(await (await call("GET", `/v1/planes/${plan.id}`)).json()).uses).toBe(
      0,
    );
    const unknown = `/v1/planes/${plan.id}/paradas/${crypto.randomUUID()}/a-mi-dia`;
    expect((await call("POST", unknown, ana.token, { tripId: t.id, dayNumber: 1 })).status).toBe(
      404,
    );
  });
});

describe("usar un plan con Idempotency-Key", () => {
  const KEY = "0b0f7a52-6a4e-4d2c-9a1f-000000000001";
  const newTrip = { trip: { arrivalDate: "2027-05-01" }, startDay: 1 };

  async function ready() {
    const world = setup();
    const ana = await world.person("ana@example.test", "Ana");
    const { plan } = await world.published(2);
    const use = async (key: string | null, body: object = newTrip, token = ana.token) => {
      const res = await world.call(
        "POST",
        `/v1/planes/${plan.id}/usar`,
        token,
        body,
        key === null ? {} : { "idempotency-key": key },
      );
      return { status: res.status, body: await res.json<{ tripId?: string }>() };
    };
    const tripCount = async (token = ana.token) =>
      (await (await world.call("GET", "/v1/viajes", token)).json<{ trips: unknown[] }>()).trips
        .length;
    return { ...world, ana, plan, use, tripCount };
  }

  it("la misma clave devuelve la primera respuesta sin crear nada más", async () => {
    const { use, tripCount } = await ready();
    const first = await use(KEY);
    expect(first.status).toBe(201);
    expect(await use(KEY)).toEqual(first);
    expect(await tripCount()).toBe(1);
  });

  it("sin clave, o con otra, cada petición crea lo suyo", async () => {
    const { use, tripCount } = await ready();
    await use(null);
    await use(null);
    await use(KEY);
    await use("0b0f7a52-6a4e-4d2c-9a1f-000000000002");
    expect(await tripCount()).toBe(4);
  });

  it("la clave es de cada cuenta", async () => {
    const { use, person, tripCount } = await ready();
    const bea = await person("bea@example.test", "Bea");
    const mine = await use(KEY);
    const hers = await use(KEY, newTrip, bea.token);
    expect(hers.status).toBe(201);
    expect(hers.body.tripId).not.toBe(mine.body.tripId);
    expect(await tripCount(bea.token)).toBe(1);
  });

  it("pasadas 24 h la clave vuelve a valer", async () => {
    const { use, identidad, tripCount } = await ready();
    await use(KEY);
    identidad.clock.now += 24 * 60 * 60 * 1000 + 1;
    // Un día después la sesión de antes ya ha caducado.
    const signIn = async () => {
      const session = await identidad.auth.signIn("ana@example.test", PASSWORD);
      if (!session.ok) throw new Error("signIn falló");
      return session.value.accessToken;
    };
    await use(KEY, newTrip, await signIn());
    expect(await tripCount(await signIn())).toBe(2);
  });

  it("si la primera petición falla, la clave queda libre", async () => {
    const { use, tripCount } = await ready();
    const bad = await use(KEY, {
      ...newTrip,
      trip: { tripId: "b1000000-0000-4000-8000-00000000000a" },
    });
    expect(bad.status).toBe(404);
    expect((await use(KEY)).status).toBe(201);
    expect(await tripCount()).toBe(1);
  });

  it("mientras la primera sigue en marcha, la repetida recibe 409 y no crea otro viaje", async () => {
    const { use, tripCount } = await ready();
    const both = await Promise.all([use(KEY), use(KEY)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await tripCount()).toBe(1);
  });

  it("si no se puede apuntar la respuesta, responde 201 igual y el reintento recibe 409 sin duplicar", async () => {
    const { use, identidad, tripCount } = await ready();
    identidad.planRepository.saveUseResponse = () => Promise.reject(new Error("base caída"));
    expect((await use(KEY)).status).toBe(201);
    expect((await use(KEY)).status).toBe(409);
    expect(await tripCount()).toBe(1);
  });

  it("una clave sin respuesta pasados 2 min se da por abandonada y se reintenta", async () => {
    const { use, identidad, tripCount } = await ready();
    const save = identidad.planRepository.saveUseResponse.bind(identidad.planRepository);
    identidad.planRepository.saveUseResponse = () => Promise.reject(new Error("base caída"));
    expect((await use(KEY)).status).toBe(201);
    expect((await use(KEY)).status).toBe(409);
    identidad.planRepository.saveUseResponse = save;
    identidad.clock.now += 2 * 60 * 1000 + 1;
    const retried = await use(KEY);
    expect(retried.status).toBe(201);
    expect(await use(KEY)).toEqual(retried);
    expect(await tripCount()).toBe(2);
  });

  it("una clave que no es un UUID da 400", async () => {
    const { use } = await ready();
    expect((await use("abc")).status).toBe(400);
  });
});
