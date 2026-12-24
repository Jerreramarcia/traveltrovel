import {
  InvitationSchema,
  PlanSchema,
  SavedListSchema,
  SavedListsSchema,
  SavedPlaceListSchema,
  SavedPlaceSchema,
  SavedPlanListSchema,
  TripSchema,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
import { buildPlan } from "./modules/planes/testing/fixtures.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";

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
  const call = (method: string, path: string, token?: string, body?: unknown) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: {
          "cf-connecting-ip": "203.0.113.7",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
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
  async function trip(token: string) {
    const res = await call("POST", "/v1/viajes", token, {
      name: "Lisboa",
      destination: LISBOA,
      startDate: "2027-03-10",
      endDate: "2027-03-12",
    });
    return TripSchema.parse(await res.json());
  }
  async function join(tripId: string, organizer: { token: string }, who: { token: string }) {
    const put = await call("PUT", `/v1/viajes/${tripId}/invitaciones/enlace`, organizer.token, {
      role: "traveler",
    });
    const url = InvitationSchema.parse(await put.json()).url;
    const res = await call(
      "POST",
      `/v1/invitaciones/${url.slice(url.lastIndexOf("/") + 1)}/aceptar`,
      who.token,
    );
    expect(res.status).toBe(200);
  }
  async function published(spec: Partial<Parameters<typeof buildPlan>[0]> = {}) {
    const built = buildPlan({ title: "Lisboa clásica", city: "Lisboa", ...spec });
    await identidad.planRepository.insert(built.plan, built.versions);
    return { plan: built.plan, stops: must(built.versions[0]).itinerary.flatMap((d) => d.stops) };
  }
  return { app, call, person, trip, join, published, identidad };
}

/** El valor, o falla el test: sin `!`. */
function must<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error("falta un valor del test");
  return value;
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;

describe("guardados: planes", () => {
  it("piden sesión", async () => {
    const { call } = setup();
    expect((await call("GET", "/v1/guardados/planes")).status).toBe(401);
  });

  it("guardar es idempotente, la ficha dice saved y quitar lo deja en false", async () => {
    const { call, person, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan } = await published();
    expect((await call("PUT", `/v1/guardados/planes/${plan.id}`, ana.token)).status).toBe(204);
    expect((await call("PUT", `/v1/guardados/planes/${plan.id}`, ana.token)).status).toBe(204);
    const list = SavedPlanListSchema.parse(
      await (await call("GET", "/v1/guardados/planes", ana.token)).json(),
    );
    expect(list.plans.map((p) => p.id)).toEqual([plan.id]);
    const detail = PlanSchema.parse(
      await (await call("GET", `/v1/planes/${plan.id}`, ana.token)).json(),
    );
    expect(detail.saved).toBe(true);
    expect((await call("DELETE", `/v1/guardados/planes/${plan.id}`, ana.token)).status).toBe(204);
    const after = PlanSchema.parse(
      await (await call("GET", `/v1/planes/${plan.id}`, ana.token)).json(),
    );
    expect(after.saved).toBe(false);
  });

  it("un plan en borrador ajeno o desconocido da 404", async () => {
    const { call, person, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan } = await published({ status: "draft", publishedVersion: null });
    const res = await call("PUT", `/v1/guardados/planes/${plan.id}`, ana.token);
    expect(res.status).toBe(404);
    expect(await errorCode(res)).toBe("NOT_FOUND");
    const unknown = await call(
      "PUT",
      "/v1/guardados/planes/00000000-0000-4000-8000-0000000000aa",
      ana.token,
    );
    expect(unknown.status).toBe(404);
    expect(
      SavedPlanListSchema.parse(await (await call("GET", "/v1/guardados/planes", ana.token)).json())
        .plans,
    ).toEqual([]);
  });

  it("un plan oculto guardado se sigue viendo para quien lo guardó (isSaved real)", async () => {
    const { call, person, published, identidad } = setup();
    const ana = await person("ana@example.test", "Ana");
    const tom = await person("tom@example.test", "Tom");
    const { plan } = await published();
    await call("PUT", `/v1/guardados/planes/${plan.id}`, ana.token);
    const stored = await identidad.planRepository.findById(plan.id);
    await identidad.planRepository.update({ ...must(stored), status: "hidden" });
    const seen = PlanSchema.parse(
      await (await call("GET", `/v1/planes/${plan.id}`, ana.token)).json(),
    );
    expect(seen).toMatchObject({ hiddenByAuthor: true, saved: true });
    expect((await call("GET", `/v1/planes/${plan.id}`, tom.token)).status).toBe(404);
    expect((await call("PUT", `/v1/guardados/planes/${plan.id}`, tom.token)).status).toBe(404);
  });
});

describe("guardados: lugares", () => {
  it("copia los datos de la parada y sigue si el plan se borra; es idempotente", async () => {
    const { call, person, published, identidad } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan, stops } = await published();
    const stop = must(stops[0]);
    const created = await call("POST", "/v1/guardados/lugares", ana.token, {
      planId: plan.id,
      stopId: stop.id,
    });
    expect(created.status).toBe(201);
    const place = SavedPlaceSchema.parse(await created.json());
    expect(place).toMatchObject({
      name: stop.name,
      kind: stop.kind,
      neighborhood: stop.neighborhood,
      lat: stop.lat,
      lng: stop.lng,
      planId: plan.id,
      planTitle: "Lisboa clásica",
    });
    const again = SavedPlaceSchema.parse(
      await (
        await call("POST", "/v1/guardados/lugares", ana.token, { planId: plan.id, stopId: stop.id })
      ).json(),
    );
    expect(again.id).toBe(place.id);
    await identidad.planRepository.deletePlan(plan.id);
    const list = SavedPlaceListSchema.parse(
      await (await call("GET", "/v1/guardados/lugares", ana.token)).json(),
    );
    expect(list.places.map((p) => p.id)).toEqual([place.id]);
    expect((await call("DELETE", `/v1/guardados/lugares/${place.id}`, ana.token)).status).toBe(204);
  });

  it("una parada que no es del plan, 404", async () => {
    const { call, person, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan } = await published();
    const res = await call("POST", "/v1/guardados/lugares", ana.token, {
      planId: plan.id,
      stopId: "00000000-0000-4000-8000-0000000000bb",
    });
    expect(res.status).toBe(404);
  });
});

describe("guardados: listas", () => {
  it("una lista de grupo la ven y editan los miembros; al salir, 404; borrar el viaje la deja privada de su creador", async () => {
    const { call, person, trip, join, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const tom = await person("tom@example.test", "Tom");
    const t = await trip(ana.token);
    await join(t.id, ana, tom);
    const { plan } = await published();

    const created = await call("POST", "/v1/guardados/listas", ana.token, {
      name: "Grupo",
      visibility: "trip",
      tripId: t.id,
    });
    expect(created.status).toBe(201);
    const list = SavedListSchema.parse(await created.json());
    const added = await call("POST", `/v1/guardados/listas/${list.id}/elementos`, tom.token, {
      planId: plan.id,
    });
    expect(added.status).toBe(201);
    const seen = SavedListSchema.parse(
      await (await call("GET", `/v1/guardados/listas/${list.id}`, ana.token)).json(),
    );
    expect(seen.items.map((i) => i.plan?.id)).toEqual([plan.id]);
    expect(
      SavedListsSchema.parse(await (await call("GET", "/v1/guardados/listas", tom.token)).json())
        .lists,
    ).toMatchObject([{ id: list.id, itemCount: 1, mine: false }]);
    expect(list.mine).toBe(true);
    expect(seen.mine).toBe(true);

    expect((await call("POST", `/v1/viajes/${t.id}/salir`, tom.token, {})).status).toBeLessThan(
      300,
    );
    expect((await call("GET", `/v1/guardados/listas/${list.id}`, tom.token)).status).toBe(404);
    expect(
      SavedListsSchema.parse(await (await call("GET", "/v1/guardados/listas", tom.token)).json())
        .lists,
    ).toEqual([]);
    // Nada se borró: Ana la sigue viendo con su elemento.
    expect(
      SavedListSchema.parse(
        await (await call("GET", `/v1/guardados/listas/${list.id}`, ana.token)).json(),
      ).items,
    ).toHaveLength(1);

    expect((await call("DELETE", `/v1/viajes/${t.id}`, ana.token)).status).toBe(204);
    const converted = SavedListSchema.parse(
      await (await call("GET", `/v1/guardados/listas/${list.id}`, ana.token)).json(),
    );
    expect(converted).toMatchObject({ visibility: "private", tripId: null });
    expect(converted.items).toHaveLength(1);
  });

  it("una lista de un viaje ajeno, 404; la privada no la ve nadie más; ListInput se valida", async () => {
    const { call, person, trip } = setup();
    const ana = await person("ana@example.test", "Ana");
    const tom = await person("tom@example.test", "Tom");
    const t = await trip(ana.token);
    const refused = await call("POST", "/v1/guardados/listas", tom.token, {
      name: "Intruso",
      visibility: "trip",
      tripId: t.id,
    });
    expect(refused.status).toBe(404);
    const bad = await call("POST", "/v1/guardados/listas", tom.token, {
      name: "Sin viaje",
      visibility: "trip",
      tripId: null,
    });
    expect(bad.status).toBe(400);
    const mine = SavedListSchema.parse(
      await (
        await call("POST", "/v1/guardados/listas", ana.token, {
          name: "Mía",
          visibility: "private",
          tripId: null,
        })
      ).json(),
    );
    expect((await call("GET", `/v1/guardados/listas/${mine.id}`, tom.token)).status).toBe(404);
    expect((await call("DELETE", `/v1/guardados/listas/${mine.id}`, tom.token)).status).toBe(404);
    expect((await call("DELETE", `/v1/guardados/listas/${mine.id}`, ana.token)).status).toBe(204);
  });

  it("un plan o lugar en dos listas; quitar un lugar lo saca de ambas; quitar un elemento", async () => {
    const { call, person, published } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan, stops } = await published();
    const place = SavedPlaceSchema.parse(
      await (
        await call("POST", "/v1/guardados/lugares", ana.token, {
          planId: plan.id,
          stopId: must(stops[0]).id,
        })
      ).json(),
    );
    const mk = async (name: string) =>
      SavedListSchema.parse(
        await (
          await call("POST", "/v1/guardados/listas", ana.token, {
            name,
            visibility: "private",
            tripId: null,
          })
        ).json(),
      );
    const [l1, l2] = [await mk("Uno"), await mk("Dos")];
    for (const l of [l1, l2]) {
      await call("POST", `/v1/guardados/listas/${l.id}/elementos`, ana.token, { planId: plan.id });
      await call("POST", `/v1/guardados/listas/${l.id}/elementos`, ana.token, {
        placeId: place.id,
      });
    }
    await call("DELETE", `/v1/guardados/lugares/${place.id}`, ana.token);
    for (const l of [l1, l2]) {
      const view = SavedListSchema.parse(
        await (await call("GET", `/v1/guardados/listas/${l.id}`, ana.token)).json(),
      );
      expect(view.items.map((i) => i.plan?.id)).toEqual([plan.id]);
      const item = must(view.items[0]);
      expect(
        (await call("DELETE", `/v1/guardados/listas/${l.id}/elementos/${item.id}`, ana.token))
          .status,
      ).toBe(204);
    }
  });

  it("borrar la cuenta quita lo guardado", async () => {
    const { call, person, published, identidad } = setup();
    const ana = await person("ana@example.test", "Ana");
    const { plan } = await published();
    await call("PUT", `/v1/guardados/planes/${plan.id}`, ana.token);
    await identidad.events.publish({
      type: "identidad.AccountDeleted",
      profileId: ana.profileId,
      occurredAt: new Date(),
    } as never);
    expect(await identidad.savedRepository.isPlanSaved(ana.profileId, plan.id)).toBe(false);
  });

  it("borrar la cuenta del dueño borra su viaje y la lista de grupo de otra persona queda como privada suya", async () => {
    const { call, person, trip, join } = setup();
    const ana = await person("ana@example.test", "Ana");
    const tom = await person("tom@example.test", "Tom");
    const t = await trip(ana.token);
    await join(t.id, ana, tom);
    const list = SavedListSchema.parse(
      await (
        await call("POST", "/v1/guardados/listas", tom.token, {
          name: "De Tom",
          visibility: "trip",
          tripId: t.id,
        })
      ).json(),
    );
    expect((await call("POST", `/v1/viajes/${t.id}/salir`, tom.token, {})).status).toBeLessThan(
      300,
    );
    const deleted = await call("DELETE", "/v1/perfil/yo", ana.token, { confirmation: "ELIMINAR" });
    expect(deleted.status).toBe(204);
    expect((await call("GET", `/v1/viajes/${t.id}`, tom.token)).status).toBe(404);
    const kept = SavedListSchema.parse(
      await (await call("GET", `/v1/guardados/listas/${list.id}`, tom.token)).json(),
    );
    expect(kept).toMatchObject({ visibility: "private", tripId: null });
  });
});
