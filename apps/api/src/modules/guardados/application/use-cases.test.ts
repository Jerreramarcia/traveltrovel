import { describe, expect, it } from "vitest";
import type { SavedRepository } from "./saved-repository.js";
import {
  ANA,
  PLAN,
  PLAN_2,
  PLAN_3,
  STOP,
  TOM,
  TRIP,
  ZED,
  planCard,
  setupGuardados,
} from "../testing/setup.js";
import {
  addListItem,
  createList,
  deleteList,
  deleteSavedPlace,
  exportSaved,
  getList,
  getPublicList,
  hideList,
  isSaved,
  listFacts,
  listLists,
  listSavedPlaces,
  listSavedPlans,
  makeListsPrivate,
  publicListsOf,
  removeListItem,
  savePlace,
  savePlan,
  unsavePlan,
  updateList,
} from "./use-cases.js";

const code = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => {
      const { code, status } = e as { code?: string; status?: number };
      return `${code ?? "?"}:${String(status)}`;
    },
  );

describe("planes guardados", () => {
  it("guardar dos veces el mismo plan deja uno", async () => {
    const { deps } = setupGuardados();
    await savePlan(deps, ANA, PLAN);
    await savePlan(deps, ANA, PLAN);
    expect((await listSavedPlans(deps, ANA)).map((p) => p.id)).toEqual([PLAN]);
    expect(await isSaved(deps, ANA, PLAN)).toBe(true);
    expect(await isSaved(deps, TOM, PLAN)).toBe(false);
  });

  it("un plan que no se ve (borrador ajeno o inexistente) da 404 y no se guarda", async () => {
    const { deps, plans } = setupGuardados();
    plans.hideFrom(ANA, PLAN);
    expect(await code(savePlan(deps, ANA, PLAN))).toBe("NOT_FOUND:404");
    expect(await code(savePlan(deps, ANA, "30000000-0000-4000-8000-0000000000ff"))).toBe(
      "NOT_FOUND:404",
    );
    expect(await listSavedPlans(deps, ANA)).toEqual([]);
  });

  it("quitar un plan no guardado no falla; un plan que ya no se ve sale de la lista, no de isSaved", async () => {
    const { deps, plans } = setupGuardados();
    await unsavePlan(deps, ANA, PLAN);
    await savePlan(deps, ANA, PLAN);
    plans.hideFrom(ANA, PLAN);
    expect(await listSavedPlans(deps, ANA)).toEqual([]);
    // Un plan oculto guardado sigue contando como guardado (lo usa `planes`).
    expect(await isSaved(deps, ANA, PLAN)).toBe(true);
    await unsavePlan(deps, ANA, PLAN);
    expect(await isSaved(deps, ANA, PLAN)).toBe(false);
  });
});

describe("lugares guardados", () => {
  it("copia nombre, tipo, barrio y coordenadas, y sigue si el plan se borra", async () => {
    const { deps, plans } = setupGuardados();
    const place = await savePlace(deps, ANA, { planId: PLAN, stopId: STOP });
    expect(place).toMatchObject({
      name: "Miradouro da Graça",
      kind: "mirador",
      neighborhood: "Graça",
      lat: 38.7167,
      lng: -9.1303,
      planId: PLAN,
      planTitle: "Lisboa en 3 días",
    });
    plans.remove(PLAN);
    expect((await listSavedPlaces(deps, ANA)).map((p) => p.id)).toEqual([place.id]);
  });

  it("guardar el mismo lugar dos veces deja uno; parada o plan desconocidos, 404", async () => {
    const { deps } = setupGuardados();
    const a = await savePlace(deps, ANA, { planId: PLAN, stopId: STOP });
    const b = await savePlace(deps, ANA, { planId: PLAN, stopId: STOP });
    expect(b.id).toBe(a.id);
    expect(await listSavedPlaces(deps, ANA)).toHaveLength(1);
    expect(
      await code(
        savePlace(deps, ANA, { planId: PLAN, stopId: "40000000-0000-4000-8000-0000000000ff" }),
      ),
    ).toBe("NOT_FOUND:404");
    expect(
      await code(
        savePlace(deps, ANA, { planId: "30000000-0000-4000-8000-0000000000ff", stopId: STOP }),
      ),
    ).toBe("NOT_FOUND:404");
  });

  it("una versión nueva del plan (paradas con ids nuevos y el mismo linaje) no duplica el lugar", async () => {
    const { deps, plans } = setupGuardados();
    const saved = await savePlace(deps, ANA, { planId: PLAN, stopId: STOP });
    const NEW_STOP = "40000000-0000-4000-8000-0000000000a1";
    const card = planCard();
    plans.add({
      ...card,
      stops: card.stops.map((s, i) => (i === 0 ? { ...s, id: NEW_STOP } : s)),
    });
    // Con el id de la parada nueva o con el de la vieja (una ficha guardada sin red), el mismo.
    expect((await savePlace(deps, ANA, { planId: PLAN, stopId: NEW_STOP })).id).toBe(saved.id);
    expect((await savePlace(deps, ANA, { planId: PLAN, stopId: STOP })).id).toBe(saved.id);
    expect(await listSavedPlaces(deps, ANA)).toHaveLength(1);
  });

  it("borrar un lugar lo quita de las listas; los de otra persona no se tocan", async () => {
    const { deps } = setupGuardados();
    const place = await savePlace(deps, ANA, { planId: PLAN, stopId: STOP });
    const list = await createList(deps, ANA, {
      name: "Comer",
      visibility: "private",
      tripId: null,
    });
    await addListItem(deps, ANA, list.id, { placeId: place.id });
    await deleteSavedPlace(deps, TOM, place.id);
    expect((await getList(deps, ANA, list.id)).items).toHaveLength(1);
    await deleteSavedPlace(deps, ANA, place.id);
    expect((await getList(deps, ANA, list.id)).items).toEqual([]);
    expect(await listSavedPlaces(deps, ANA)).toEqual([]);
  });
});

describe("carreras y exportación", () => {
  it("guardar el mismo lugar a la vez devuelve el que ya existe, no un id inventado", async () => {
    const { deps, repo } = setupGuardados();
    // La otra petición ya insertó, pero esta aún no lo veía al mirar.
    const blind = Object.create(repo) as SavedRepository;
    blind.findPlace = () => Promise.resolve(null);
    const racing = { ...deps, repo: blind };
    const first = await savePlace(racing, ANA, { planId: PLAN, stopId: STOP });
    const second = await savePlace(racing, ANA, { planId: PLAN, stopId: STOP });
    expect(second.id).toBe(first.id);
    expect(await listSavedPlaces(deps, ANA)).toHaveLength(1);
  });

  it("la descarga incluye las listas de grupo que creé en un viaje que ya dejé y las que veo", async () => {
    const { deps, members } = setupGuardados();
    const mine = await createList(deps, ANA, {
      name: "Mi grupo",
      visibility: "trip",
      tripId: TRIP,
    });
    const toms = await createList(deps, TOM, { name: "De Tom", visibility: "trip", tripId: TRIP });
    members.remove(TRIP, ANA);
    const out = (await exportSaved(deps, ANA)) as { lists: { name: string }[] };
    expect(out.lists.map((l) => l.name)).toEqual(["Mi grupo"]);
    members.add(TRIP, ANA);
    const again = (await exportSaved(deps, ANA)) as { lists: { name: string }[] };
    expect(again.lists.map((l) => l.name).sort()).toEqual(["De Tom", "Mi grupo"]);
    expect([mine.id, toms.id]).toHaveLength(2);
  });
});

describe("listas", () => {
  it("una lista privada solo la ve su dueña", async () => {
    const { deps } = setupGuardados();
    const list = await createList(deps, ANA, { name: "Mía", visibility: "private", tripId: null });
    expect(await code(getList(deps, TOM, list.id))).toBe("NOT_FOUND:404");
    expect(await code(deleteList(deps, TOM, list.id))).toBe("NOT_FOUND:404");
    expect((await listLists(deps, TOM)).map((l) => l.id)).toEqual([]);
    expect((await listLists(deps, ANA)).map((l) => l.id)).toEqual([list.id]);
  });

  it("una lista de grupo la ven y editan los miembros; tras salir, 404; no miembro no la crea", async () => {
    const { deps, members } = setupGuardados();
    const list = await createList(deps, ANA, { name: "Grupo", visibility: "trip", tripId: TRIP });
    expect(list).toMatchObject({ visibility: "trip", tripId: TRIP });
    const item = await addListItem(deps, TOM, list.id, { planId: PLAN });
    expect((await getList(deps, ANA, list.id)).items.map((i) => i.id)).toEqual([item.id]);
    await updateList(deps, TOM, list.id, { name: "Renombrada", visibility: "trip", tripId: TRIP });
    expect((await getList(deps, ANA, list.id)).name).toBe("Renombrada");
    expect((await listLists(deps, TOM)).map((l) => l.itemCount)).toEqual([1]);
    // `mine` es true solo para quien la creó.
    expect(list.mine).toBe(true);
    expect((await getList(deps, ANA, list.id)).mine).toBe(true);
    expect((await getList(deps, TOM, list.id)).mine).toBe(false);
    expect((await listLists(deps, ANA)).map((l) => l.mine)).toEqual([true]);
    expect((await listLists(deps, TOM)).map((l) => l.mine)).toEqual([false]);

    members.remove(TRIP, TOM);
    expect(await code(getList(deps, TOM, list.id))).toBe("NOT_FOUND:404");
    expect(await code(addListItem(deps, TOM, list.id, { planId: PLAN_2 }))).toBe("NOT_FOUND:404");
    expect(await listLists(deps, TOM)).toEqual([]);
    // Nada se borró: sigue para quien queda.
    expect((await getList(deps, ANA, list.id)).items).toHaveLength(1);

    expect(await code(createList(deps, ZED, { name: "X", visibility: "trip", tripId: TRIP }))).toBe(
      "NOT_FOUND:404",
    );
  });

  it("solo quien la creó cambia su visibilidad o la borra; otro miembro, 403", async () => {
    const { deps } = setupGuardados();
    const list = await createList(deps, ANA, { name: "Grupo", visibility: "trip", tripId: TRIP });
    expect(
      await code(
        updateList(deps, TOM, list.id, { name: "G", visibility: "private", tripId: null }),
      ),
    ).toBe("FORBIDDEN:403");
    expect(await code(deleteList(deps, TOM, list.id))).toBe("FORBIDDEN:403");
    await updateList(deps, ANA, list.id, { name: "Mía", visibility: "private", tripId: null });
    expect(await code(getList(deps, TOM, list.id))).toBe("NOT_FOUND:404");
    await deleteList(deps, ANA, list.id);
    expect(await code(getList(deps, ANA, list.id))).toBe("NOT_FOUND:404");
  });

  it("un plan o un lugar puede estar en dos listas, y el mismo en una sola vez", async () => {
    const { deps } = setupGuardados();
    const place = await savePlace(deps, ANA, { planId: PLAN, stopId: STOP });
    const l1 = await createList(deps, ANA, { name: "Uno", visibility: "private", tripId: null });
    const l2 = await createList(deps, ANA, { name: "Dos", visibility: "private", tripId: null });
    for (const l of [l1, l2]) {
      await addListItem(deps, ANA, l.id, { planId: PLAN });
      await addListItem(deps, ANA, l.id, { placeId: place.id });
    }
    const again = await addListItem(deps, ANA, l1.id, { planId: PLAN });
    const view = await getList(deps, ANA, l1.id);
    expect(view.items).toHaveLength(2);
    expect(view.items.find((i) => i.plan)?.id).toBe(again.id);
    expect(view.items.find((i) => i.place)?.place?.name).toBe("Miradouro da Graça");
    expect((await getList(deps, ANA, l2.id)).items).toHaveLength(2);
    await removeListItem(deps, ANA, l1.id, again.id);
    expect((await getList(deps, ANA, l1.id)).items).toHaveLength(1);
  });

  it("solo se añade un plan que se ve y un lugar propio; un plan que deja de verse sale de la lista", async () => {
    const { deps, plans } = setupGuardados();
    const list = await createList(deps, ANA, { name: "L", visibility: "private", tripId: null });
    const tomPlace = await savePlace(deps, TOM, { planId: PLAN, stopId: STOP });
    expect(await code(addListItem(deps, ANA, list.id, { placeId: tomPlace.id }))).toBe(
      "NOT_FOUND:404",
    );
    plans.hideFrom(ANA, PLAN_2);
    expect(await code(addListItem(deps, ANA, list.id, { planId: PLAN_2 }))).toBe("NOT_FOUND:404");
    await addListItem(deps, ANA, list.id, { planId: PLAN });
    plans.hideFrom(ANA, PLAN);
    expect((await getList(deps, ANA, list.id)).items).toEqual([]);
    expect(
      await code(removeListItem(deps, ANA, list.id, "50000000-0000-4000-8000-0000000000ff")),
    ).toBe("NOT_FOUND:404");
  });
});

describe("listas públicas (fase 6b)", () => {
  const PUBLIC = { visibility: "public", tripId: null } as const;
  const photo = (id: string) => ({
    id,
    kind: "photo" as const,
    stopId: null,
    width: 1200,
    height: 800,
    durationSeconds: null,
    position: 0,
  });
  const withCover = (id: string, title: string, mediaId: string) => {
    const card = planCard(id, title);
    return { ...card, summary: { ...card.summary, cover: photo(mediaId) } };
  };
  const MEDIA_2 = "60000000-0000-4000-8000-000000000002";
  const MEDIA_3 = "60000000-0000-4000-8000-000000000003";

  it("sin sesión solo enseña los planes publicados y visibles; la portada es la foto del primer plan con foto que se ve", async () => {
    const { deps, plans } = setupGuardados();
    // Oporto tiene foto pero está retirado: no sale ni da la portada.
    plans.add(withCover(PLAN_2, "Oporto", MEDIA_2));
    plans.add(withCover(PLAN_3, "Faro", MEDIA_3));
    plans.hideFrom(null, PLAN_2);
    const list = await createList(deps, ANA, { name: "Portugal", ...PUBLIC });
    const place = await savePlace(deps, ANA, { planId: PLAN, stopId: STOP });
    await addListItem(deps, ANA, list.id, { planId: PLAN_2 });
    await addListItem(deps, ANA, list.id, { planId: PLAN });
    await addListItem(deps, ANA, list.id, { placeId: place.id });
    await addListItem(deps, ANA, list.id, { planId: PLAN_3 });
    const seen = await getPublicList(deps, list.id);
    expect(seen).toEqual({
      id: list.id,
      name: "Portugal",
      cover: { planId: PLAN_3, ...photo(MEDIA_3) },
      owner: { name: "Ana", profileLink: { username: "ana", profileId: ANA } },
      items: [
        { type: "plan", plan: planCard(PLAN).summary },
        { type: "place", place },
        { type: "plan", plan: withCover(PLAN_3, "Faro", MEDIA_3).summary },
      ],
    });
    // Su dueña sigue viendo Oporto en la lista desde Guardados.
    expect((await getList(deps, ANA, list.id)).items).toHaveLength(4);
    expect(await publicListsOf(deps, ANA)).toEqual([
      { id: list.id, name: "Portugal", cover: { planId: PLAN_3, ...photo(MEDIA_3) }, itemCount: 3 },
    ]);
  });

  it("crear o pasar a pública sin «Perfil público» da 409 PROFILE_NOT_PUBLIC y no cambia nada", async () => {
    const { deps } = setupGuardados();
    expect(await code(createList(deps, TOM, { name: "Mía", ...PUBLIC }))).toBe(
      "PROFILE_NOT_PUBLIC:409",
    );
    expect(await listLists(deps, TOM)).toEqual([]);
    const list = await createList(deps, TOM, { name: "Mía", visibility: "private", tripId: null });
    expect(await code(updateList(deps, TOM, list.id, { name: "Mía", ...PUBLIC }))).toBe(
      "PROFILE_NOT_PUBLIC:409",
    );
    expect((await getList(deps, TOM, list.id)).visibility).toBe("private");
    // Con el perfil público, una privada sí; una de grupo nunca pasa a pública (400), ni siquiera
    // su creadora: es de todo el grupo.
    const shared = await createList(deps, ANA, { name: "Grupo", visibility: "trip", tripId: TRIP });
    expect(await code(updateList(deps, TOM, shared.id, { name: "Grupo", ...PUBLIC }))).toBe(
      "FORBIDDEN:403",
    );
    expect(await code(updateList(deps, ANA, shared.id, { name: "Grupo", ...PUBLIC }))).toBe(
      "INVALID_REQUEST:400",
    );
    expect((await getList(deps, ANA, shared.id)).visibility).toBe("trip");
    const own = await createList(deps, ANA, { name: "Mía", visibility: "private", tripId: null });
    expect((await updateList(deps, ANA, own.id, { name: "Mía", ...PUBLIC })).visibility).toBe(
      "public",
    );
  });

  it("una lista pública es de su dueña en Guardados: otra persona no la ve ni la toca por ahí", async () => {
    const { deps } = setupGuardados();
    const list = await createList(deps, ANA, { name: "Portugal", ...PUBLIC });
    expect((await listLists(deps, ANA)).map((l) => [l.id, l.visibility])).toEqual([
      [list.id, "public"],
    ]);
    expect(await listLists(deps, TOM)).toEqual([]);
    expect(await code(getList(deps, TOM, list.id))).toBe("NOT_FOUND:404");
    expect(await code(addListItem(deps, TOM, list.id, { planId: PLAN }))).toBe("NOT_FOUND:404");
    expect(await code(deleteList(deps, TOM, list.id))).toBe("NOT_FOUND:404");
  });

  it("apagar el perfil público la deja en «Solo yo» y su enlace da 404", async () => {
    const { deps, owners } = setupGuardados();
    const list = await createList(deps, ANA, { name: "Portugal", ...PUBLIC });
    await addListItem(deps, ANA, list.id, { planId: PLAN });
    owners.set(ANA, { name: "Ana", username: null });
    await makeListsPrivate(deps, ANA);
    expect((await getList(deps, ANA, list.id)).visibility).toBe("private");
    expect((await getList(deps, ANA, list.id)).items).toHaveLength(1);
    expect(await code(getPublicList(deps, list.id))).toBe("NOT_FOUND:404");
    expect(await publicListsOf(deps, ANA)).toEqual([]);
  });

  it("solo una lista pública tiene enlace: privada, de grupo, inexistente o de una dueña sin perfil público, 404", async () => {
    const { deps, owners } = setupGuardados();
    const mine = await createList(deps, ANA, { name: "Mía", visibility: "private", tripId: null });
    const shared = await createList(deps, ANA, { name: "Grupo", visibility: "trip", tripId: TRIP });
    for (const id of [mine.id, shared.id, "50000000-0000-4000-8000-0000000000ff"]) {
      expect(await code(getPublicList(deps, id))).toBe("NOT_FOUND:404");
    }
    // Si el evento se perdiera, la lectura tampoco la enseña: ni sin perfil público ni sin cuenta.
    const pub = await createList(deps, ANA, { name: "Portugal", ...PUBLIC });
    owners.set(ANA, { name: "Ana", username: null });
    expect(await code(getPublicList(deps, pub.id))).toBe("NOT_FOUND:404");
    owners.set(ANA, null);
    expect(await code(getPublicList(deps, pub.id))).toBe("NOT_FOUND:404");
  });

  it("un lugar cuyo plan ya no se ve sale sin plan (planId y planTitle a null)", async () => {
    const { deps, plans } = setupGuardados();
    const list = await createList(deps, ANA, { name: "Portugal", ...PUBLIC });
    const place = await savePlace(deps, ANA, { planId: PLAN, stopId: STOP });
    await addListItem(deps, ANA, list.id, { placeId: place.id });
    plans.hideFrom(null, PLAN);
    expect((await getPublicList(deps, list.id)).items).toEqual([
      { type: "place", place: { ...place, planId: null, planTitle: null } },
    ]);
    // Su dueña lo sigue viendo con su plan en Guardados.
    expect((await getList(deps, ANA, list.id)).items[0]?.place?.planId).toBe(PLAN);
  });
});

describe("listas retiradas por moderación (fase 6b)", () => {
  const PUBLIC = { visibility: "public", tripId: null } as const;

  it("hideList la pasa a «Solo yo», la marca y su dueña ya no puede volver a hacerla pública", async () => {
    const { deps } = setupGuardados();
    const list = await createList(deps, ANA, { name: "Portugal", ...PUBLIC });
    expect(await listFacts(deps, list.id)).toEqual({
      ownerProfileId: ANA,
      name: "Portugal",
      visible: true,
    });
    expect(await hideList(deps, list.id)).toEqual({ ownerProfileId: ANA, name: "Portugal" });
    expect(await listFacts(deps, list.id)).toEqual({
      ownerProfileId: ANA,
      name: "Portugal",
      visible: false,
    });
    expect((await getList(deps, ANA, list.id)).visibility).toBe("private");
    // La app lo sabe para no ofrecer «Pública» (`moderated`).
    expect((await getList(deps, ANA, list.id)).moderated).toBe(true);
    expect(list.moderated).toBe(false);
    expect(await code(getPublicList(deps, list.id))).toBe("NOT_FOUND:404");
    expect(await code(updateList(deps, ANA, list.id, { name: "Portugal", ...PUBLIC }))).toBe(
      "INVALID_REQUEST:409",
    );
    // Renombrarla sí.
    const renamed = await updateList(deps, ANA, list.id, {
      name: "Otra",
      visibility: "private",
      tripId: null,
    });
    expect(renamed.name).toBe("Otra");
    expect(renamed.moderated).toBe(true);
    expect(await hideList(deps, "50000000-0000-4000-8000-0000000000ff")).toBeNull();
    expect(await listFacts(deps, "50000000-0000-4000-8000-0000000000ff")).toBeNull();
  });

  it("un guardado de su dueña que llega después de la retirada no la vuelve a hacer pública: 409", async () => {
    const { deps, repo } = setupGuardados();
    const list = await createList(deps, ANA, { name: "Portugal", ...PUBLIC });
    // La dueña ya la leyó pública; la moderación la retira justo antes de que se escriba el cambio.
    const findList = repo.findList.bind(repo);
    let raced = false;
    repo.findList = async (id) => {
      const found = await findList(id);
      if (!raced) {
        raced = true;
        await hideList(deps, list.id);
      }
      return found;
    };
    expect(await code(updateList(deps, ANA, list.id, { name: "Lisboa", ...PUBLIC }))).toBe(
      "INVALID_REQUEST:409",
    );
    repo.findList = findList;
    expect(await getList(deps, ANA, list.id)).toMatchObject({
      name: "Portugal",
      visibility: "private",
    });
  });
});
