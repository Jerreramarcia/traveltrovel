import { describe, expect, it } from "vitest";
import { nextTestId, type PlanSpec } from "../testing/fixtures.js";
import { ANA, BEA, STRANGER, setupPublic as setup } from "../testing/public-setup.js";
import { APP_AUTHOR_NAME } from "./ports.js";
import {
  creatorStats,
  getPublicPlan,
  getPublicPlanMedia,
  listPublicPlans,
} from "./public-use-cases.js";
import { reindexPlan } from "./reindex.js";

const QUERY = { limit: 20 } as const;

describe("getPublicPlan", () => {
  it("lee sin sesión un plan publicado, sin las fuentes", async () => {
    const { deps, add } = setup();
    const plan = await add({ title: "Lisboa en 3 días", city: "Lisboa", withExcursion: true });
    const view = await getPublicPlan(deps, null, plan.id);
    expect(view).toMatchObject({
      id: plan.id,
      title: "Lisboa en 3 días",
      city: "Lisboa",
      country: "PT",
      days: 3,
      stops: 5,
      version: 1,
      pace: "medio",
      hiddenByAuthor: false,
      saved: false,
      uses: 0,
      featured: false,
      author: { kind: "app", name: APP_AUTHOR_NAME },
      cover: null,
      media: [],
      timeZone: "Europe/Lisbon",
      checkedOn: "2026-12-23",
    });
    expect(view.itinerary).toHaveLength(3);
    expect(view.itinerary[0]?.excursion?.destination).toBe("Sintra");
    expect(view.itinerary[0]?.stops[0]).toMatchObject({
      name: "Mosteiro dos Jerónimos",
      priceLevel: "€€",
      isHiddenGem: false,
      travelToNext: { mode: "a pie", minutes: 5, note: "Por la ribera" },
    });
    // Ni en las paradas ni en ningún otro sitio: nada de `sources`.
    expect(JSON.stringify(view)).not.toContain("sources");
    expect(JSON.stringify(view)).not.toContain("wikipedia");
  });

  it("firma con el nombre de la persona los planes de un perfil", async () => {
    const { deps, add } = setup();
    const plan = await add({
      title: "Lisboa de Ana",
      city: "Lisboa",
      authorKind: "profile",
      authorProfileId: ANA,
    });
    expect((await getPublicPlan(deps, null, plan.id)).author).toEqual({
      kind: "profile",
      name: "Ana Pérez",
      profileLink: { username: null, profileId: ANA },
    });
  });

  it("da 404 a un plan que no existe", async () => {
    const { deps } = setup();
    await expect(getPublicPlan(deps, null, nextTestId())).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  // Foco de revisión 1.
  it.each(["draft", "in_review", "rejected"] as const)(
    "da 404 a un plan %s a un desconocido, a otra cuenta y a su autor",
    async (status) => {
      const { deps, add } = setup();
      const plan = await add({
        title: "Sin aprobar",
        city: "Lisboa",
        status,
        authorKind: "profile",
        authorProfileId: ANA,
      });
      for (const viewer of [null, STRANGER, ANA]) {
        await expect(getPublicPlan(deps, viewer, plan.id)).rejects.toMatchObject({
          code: "NOT_FOUND",
          status: 404,
        });
      }
    },
  );

  it.each(["published", "in_review", "rejected"] as const)(
    "con la versión 2 en curso (plan %s) se sigue viendo la 1 publicada",
    async (status) => {
      const { deps, add, plans } = setup();
      const plan = await add(
        { title: "Versión uno", city: "Lisboa" },
        { nextVersionTitle: "Versión dos" },
      );
      if (status !== "published") await plans.update({ ...plan, status, currentVersion: 2 });
      const view = await getPublicPlan(deps, null, plan.id);
      expect(view.title).toBe("Versión uno");
      expect(view.version).toBe(1);
      const listed = await listPublicPlans(deps, QUERY);
      expect(listed.plans.map((p) => p.title)).toEqual(["Versión uno"]);
    },
  );

  it("un plan oculto: 404 a un desconocido y se ve, con hiddenByAuthor, a su autor y a quien lo guardó", async () => {
    const { deps, add, saved } = setup();
    const plan = await add({
      title: "Retirado",
      city: "Lisboa",
      status: "hidden",
      authorKind: "profile",
      authorProfileId: ANA,
    });
    saved.save(BEA, plan.id);
    for (const viewer of [null, STRANGER]) {
      await expect(getPublicPlan(deps, viewer, plan.id)).rejects.toMatchObject({ status: 404 });
    }
    const asAuthor = await getPublicPlan(deps, ANA, plan.id);
    expect(asAuthor).toMatchObject({ hiddenByAuthor: true, title: "Retirado" });
    const asSaver = await getPublicPlan(deps, BEA, plan.id);
    expect(asSaver).toMatchObject({ hiddenByAuthor: true, saved: true });
  });

  it("marca saved para quien lo guardó y no para los demás", async () => {
    const { deps, add, saved } = setup();
    const plan = await add({ title: "Guardado", city: "Lisboa" });
    saved.save(BEA, plan.id);
    expect((await getPublicPlan(deps, BEA, plan.id)).saved).toBe(true);
    expect((await getPublicPlan(deps, STRANGER, plan.id)).saved).toBe(false);
    expect((await getPublicPlan(deps, null, plan.id)).saved).toBe(false);
  });

  it("enseña los medios de la versión publicada, no los de la siguiente", async () => {
    const { deps, add, media, select } = setup();
    const plan = await add(
      { title: "Con fotos", city: "Lisboa" },
      { nextVersionTitle: "Con fotos 2" },
    );
    const p1 = nextTestId();
    const v1 = nextTestId();
    const secret = nextTestId();
    media.add(plan.id, 1, { id: p1, position: 0 });
    media.add(plan.id, 1, { id: v1, kind: "video", durationSeconds: 12.5, position: 1 });
    media.add(plan.id, 2, { id: secret, position: 0 });
    await select(plan.id, 1, [p1, v1]);
    await select(plan.id, 2, [secret]);
    const view = await getPublicPlan(deps, null, plan.id);
    expect(view.media.map((m) => m.id)).toEqual([p1, v1]);
    expect(view.media[1]).toMatchObject({ kind: "video", durationSeconds: 12.5 });
    expect(view.cover?.id).toBe(p1);
  });

  it("solo enseña lo que elige la selección de la versión publicada; sin selección, nada", async () => {
    const { deps, add, media, select } = setup();
    const plan = await add({ title: "Con restos", city: "Lisboa" });
    const kept = nextTestId();
    const left = nextTestId();
    media.add(plan.id, 1, { id: left, position: 0 });
    media.add(plan.id, 1, { id: kept, position: 1 });
    // Sin la selección de la versión (no hay borrador): ninguna.
    expect((await getPublicPlan(deps, null, plan.id)).media).toEqual([]);
    // Una fila que debía retirarse y no se pudo (falló el arreglo tras confirmar) no sale.
    await select(plan.id, 1, [kept]);
    const view = await getPublicPlan(deps, null, plan.id);
    expect(view.media.map((m) => m.id)).toEqual([kept]);
    expect(view.cover?.id).toBe(kept);
    const [summary] = (await listPublicPlans(deps, QUERY)).plans;
    expect(summary?.cover?.id).toBe(kept);
    await expect(getPublicPlanMedia(deps, null, plan.id, left, "imagen")).rejects.toMatchObject({
      status: 404,
    });
    expect((await getPublicPlanMedia(deps, null, plan.id, kept, "imagen")).file.kind).toBe("file");
  });
});

describe("listPublicPlans", () => {
  it("lista solo los publicados, por usos y luego el más reciente", async () => {
    const { deps, add } = setup();
    await add({ title: "Poco usado", city: "Lisboa", uses: 1 });
    await add({ title: "Muy usado", city: "Kioto", country: "JP", uses: 9, days: 4 });
    await add({ title: "Borrador", city: "Roma", status: "draft" });
    await add({ title: "Oculto", city: "Roma", status: "hidden" });
    const list = await listPublicPlans(deps, QUERY);
    expect(list.plans.map((p) => p.title)).toEqual(["Muy usado", "Poco usado"]);
    expect(list.nextCursor).toBeNull();
    expect(list.plans[0]).toMatchObject({
      city: "Kioto",
      country: "JP",
      days: 4,
      stops: 6,
      uses: 9,
      author: { kind: "app", name: APP_AUTHOR_NAME },
    });
    expect(JSON.stringify(list)).not.toContain("sources");
  });

  it("no enseña un plan que el índice aún conserva pero ya no es público", async () => {
    const { deps, add, plans } = setup();
    const plan = await add({ title: "Se oculta", city: "Lisboa" });
    await plans.update({ ...plan, status: "hidden" });
    expect((await listPublicPlans(deps, QUERY)).plans).toEqual([]);
  });

  it("busca por texto sin distinguir mayúsculas ni tildes, y por una parada", async () => {
    const { deps, add } = setup();
    await add({
      title: "Lisboa en 3 días",
      city: "Lisboa",
      stopNames: ["Miradouro da Senhora do Monte"],
    });
    await add({ title: "Kioto en 4 días", city: "Kioto", country: "JP", days: 4 });
    for (const q of ["lisboa", "LISBOA", "Lisbóa", "miradouro"]) {
      const found = await listPublicPlans(deps, { q, limit: 20 });
      expect(found.plans.map((p) => p.city)).toEqual(["Lisboa"]);
    }
    // Kioto por el parecido de la ciudad.
    expect(
      (await listPublicPlans(deps, { q: "kyoto", limit: 20 })).plans.map((p) => p.city),
    ).toEqual(["Kioto"]);
  });

  it("filtra por duración, categoría y destacados", async () => {
    const { deps, add } = setup();
    await add({ title: "Tres días", city: "Lisboa", days: 3, categories: ["cultura"] });
    await add({
      title: "Cuatro días",
      city: "Roma",
      days: 4,
      categories: ["gastronomia"],
      featured: true,
    });
    const titles = async (query: Parameters<typeof listPublicPlans>[1]) =>
      (await listPublicPlans(deps, query)).plans.map((p) => p.title);
    expect(await titles({ duracion: "4+", limit: 20 })).toEqual(["Cuatro días"]);
    expect(await titles({ duracion: "3", limit: 20 })).toEqual(["Tres días"]);
    expect(await titles({ categoria: "gastronomia", limit: 20 })).toEqual(["Cuatro días"]);
    expect(await titles({ destacados: true, limit: 20 })).toEqual(["Cuatro días"]);
    expect(await titles({ q: "lisboa", duracion: "4+", limit: 20 })).toEqual([]);
  });

  it("pagina con el cursor", async () => {
    const { deps, add } = setup();
    for (const [i, city] of ["Lisboa", "Roma", "Kioto"].entries()) {
      await add({ title: `Plan ${city}`, city, uses: 10 - i });
    }
    const first = await listPublicPlans(deps, { limit: 2 });
    expect(first.plans.map((p) => p.city)).toEqual(["Lisboa", "Roma"]);
    const second = await listPublicPlans(deps, { limit: 2, cursor: first.nextCursor as string });
    expect(second.plans.map((p) => p.city)).toEqual(["Kioto"]);
    expect(second.nextCursor).toBeNull();
  });

  it("pone de portada la primera foto de la versión publicada", async () => {
    const { deps, add, media, select } = setup();
    const plan = await add({ title: "Con portada", city: "Lisboa" });
    const photo = nextTestId();
    media.add(plan.id, 1, { id: photo, position: 0 });
    await select(plan.id, 1, [photo]);
    const [summary] = (await listPublicPlans(deps, QUERY)).plans;
    expect(summary?.cover).toMatchObject({ id: photo, kind: "photo" });
  });
});

describe("reindexPlan", () => {
  it("indexa los publicados y quita los ocultos o sin aprobar", async () => {
    const { deps, add, plans, search } = setup();
    const plan = await add({ title: "Lisboa", city: "Lisboa" });
    expect((await search.search({ limit: 5 })).ids).toEqual([plan.id]);
    await plans.update({ ...plan, status: "hidden" });
    await reindexPlan(deps, plan.id);
    expect((await search.search({ limit: 5 })).ids).toEqual([]);
    await plans.update({ ...plan, status: "published", uses: 4, featured: true });
    await reindexPlan(deps, plan.id);
    expect((await search.search({ featured: true, limit: 5 })).ids).toEqual([plan.id]);
    // Un plan que no existe no se indexa y no falla.
    await reindexPlan(deps, nextTestId());
  });
});

describe("getPublicPlan: solo lo aprobado", () => {
  it("si la versión publicada no está en estado published (dato incoherente), 404", async () => {
    const { deps, plans, add } = setup();
    const plan = await add({ title: "Rara", city: "Lisboa" });
    const version = await plans.getVersion(plan.id, 1);
    if (!version) throw new Error("sin versión");
    for (const state of ["draft", "in_review", "rejected"] as const) {
      await plans.putVersion({ ...version, state });
      await expect(getPublicPlan(deps, null, plan.id)).rejects.toMatchObject({ status: 404 });
    }
    await plans.putVersion({ ...version, state: "published" });
    expect((await getPublicPlan(deps, null, plan.id)).title).toBe("Rara");
  });
});

describe("getPublicPlanMedia", () => {
  async function withMedia(spec: PlanSpec = { title: "Con fotos", city: "Lisboa" }) {
    const ctx = setup();
    const plan = await ctx.add(spec, { nextVersionTitle: "Con fotos 2" });
    const photo = nextTestId();
    const video = nextTestId();
    const draftPhoto = nextTestId();
    ctx.media.add(plan.id, 1, { id: photo });
    ctx.media.add(
      plan.id,
      1,
      { id: video, kind: "video", durationSeconds: 9 },
      new Uint8Array(100),
    );
    ctx.media.add(plan.id, 2, { id: draftPhoto });
    await ctx.select(plan.id, 1, [photo, video]);
    return { ...ctx, plan, photo, video, draftPhoto };
  }

  it("sirve a cualquiera los medios de la versión publicada, con caché pública", async () => {
    const { deps, plan, photo } = await withMedia();
    const served = await getPublicPlanMedia(deps, null, plan.id, photo, "imagen");
    expect(served.file.kind).toBe("file");
    expect(served.publicCache).toBe(true);
  });

  it("solo busca quién mira si el plan está oculto, no en cada fichero", async () => {
    const { deps, plan, photo } = await withMedia();
    let lookups = 0;
    const viewer = () => {
      lookups += 1;
      return Promise.resolve(ANA);
    };
    await getPublicPlanMedia(deps, viewer, plan.id, photo, "imagen");
    await getPublicPlanMedia(deps, viewer, plan.id, photo, "miniatura");
    expect(lookups).toBe(0);

    const hidden = await withMedia({
      title: "Oculto",
      city: "Lisboa",
      status: "hidden",
      authorKind: "profile",
      authorProfileId: ANA,
    });
    const served = await getPublicPlanMedia(
      hidden.deps,
      viewer,
      hidden.plan.id,
      hidden.photo,
      "imagen",
    );
    expect(served.publicCache).toBe(false);
    expect(lookups).toBe(1);
  });

  it("da 404 a los medios de una versión sin aprobar (con o sin sesión)", async () => {
    const { deps, plan, draftPhoto } = await withMedia();
    for (const viewer of [null, STRANGER, ANA]) {
      await expect(
        getPublicPlanMedia(deps, viewer, plan.id, draftPhoto, "imagen"),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    }
  });

  it.each(["draft", "in_review", "rejected"] as const)(
    "da 404 a los medios de un plan %s sin versión publicada",
    async (status) => {
      const { deps, plan, plans, photo } = await withMedia();
      await plans.update({ ...plan, status, publishedVersion: null });
      await expect(getPublicPlanMedia(deps, null, plan.id, photo, "imagen")).rejects.toMatchObject({
        status: 404,
      });
    },
  );

  it("da 404 a un medio de otro plan, a un id que no existe y a una variante que no es de su tipo", async () => {
    const { deps, add, plan, photo, video } = await withMedia();
    const other = await add({ title: "Otro", city: "Roma" });
    await expect(getPublicPlanMedia(deps, null, other.id, photo, "imagen")).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      getPublicPlanMedia(deps, null, plan.id, nextTestId(), "imagen"),
    ).rejects.toMatchObject({ status: 404 });
    // Una foto no tiene vídeo ni portada; un vídeo no tiene imagen ni miniatura.
    for (const variant of ["video", "portada"] as const) {
      await expect(getPublicPlanMedia(deps, null, plan.id, photo, variant)).rejects.toMatchObject({
        status: 404,
      });
    }
    for (const variant of ["imagen", "miniatura"] as const) {
      await expect(getPublicPlanMedia(deps, null, plan.id, video, variant)).rejects.toMatchObject({
        status: 404,
      });
    }
  });

  it("pasa la miniatura como vista previa y el rango al vídeo", async () => {
    const { deps, plan, photo, video, media } = await withMedia();
    await getPublicPlanMedia(deps, null, plan.id, photo, "miniatura");
    const ranged = await getPublicPlanMedia(deps, null, plan.id, video, "video", "bytes=10-19");
    expect(media.served).toEqual([
      { mediaId: photo, variant: "preview", range: undefined },
      { mediaId: video, variant: "main", range: "bytes=10-19" },
    ]);
    expect(ranged.file).toMatchObject({ kind: "file", range: { offset: 10, length: 10 } });
    const poster = await getPublicPlanMedia(deps, null, plan.id, video, "portada");
    expect(poster.file.kind).toBe("file");
  });

  it("un plan oculto solo sirve sus medios a su autor y a quien lo guardó, sin caché pública", async () => {
    const { deps, plan, photo, saved } = await withMedia({
      title: "Oculto",
      city: "Lisboa",
      status: "hidden",
      authorKind: "profile",
      authorProfileId: ANA,
    });
    saved.save(BEA, plan.id);
    await expect(getPublicPlanMedia(deps, null, plan.id, photo, "imagen")).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      getPublicPlanMedia(deps, STRANGER, plan.id, photo, "imagen"),
    ).rejects.toMatchObject({ status: 404 });
    for (const viewer of [ANA, BEA]) {
      const served = await getPublicPlanMedia(deps, viewer, plan.id, photo, "imagen");
      expect(served.publicCache).toBe(false);
    }
  });
});

describe("fase 6b: insignia, nota, «Mejor valorados» y creadores ocultos", () => {
  it("la tarjeta y la ficha llevan la insignia, la nota y el enlace al autor", async () => {
    const { deps, add, authors } = setup();
    authors.publicUsername(ANA, "ana");
    const plan = await add({
      title: "Lisboa de Ana",
      city: "Lisboa",
      authorKind: "profile",
      authorProfileId: ANA,
      verified: true,
      ratingAvg: 4.75,
      ratingCount: 4,
    });
    const app = await add({ title: "Lisboa de la app", city: "Lisboa", uses: 0 });
    const cards = (await listPublicPlans(deps, QUERY)).plans;
    expect(cards.find((c) => c.id === plan.id)).toMatchObject({
      verified: true,
      rating: { average: 4.75, count: 4 },
      author: {
        kind: "profile",
        name: "Ana Pérez",
        profileLink: { username: "ana", profileId: ANA },
      },
    });
    expect(cards.find((c) => c.id === app.id)).toMatchObject({
      verified: false,
      rating: { average: null, count: 0 },
      author: { kind: "app", profileLink: null },
    });
    expect(await getPublicPlan(deps, null, plan.id)).toMatchObject({
      verified: true,
      rating: { average: 4.75, count: 4 },
    });
  });

  /** 5,0 con 1 reseña, 4,8 con 40, 4,6 con 3 y sin reseñas con 90 usos. */
  async function rated(add: ReturnType<typeof setup>["add"]) {
    const one = await add({
      title: "Una reseña",
      city: "Lisboa",
      ratingAvg: 5,
      ratingCount: 1,
      uses: 2,
    });
    const forty = await add({
      title: "Cuarenta",
      city: "Lisboa",
      ratingAvg: 4.8,
      ratingCount: 40,
      uses: 50,
    });
    const three = await add({
      title: "Tres",
      city: "Lisboa",
      ratingAvg: 4.6,
      ratingCount: 3,
      uses: 4,
      verified: true,
    });
    const none = await add({ title: "Sin reseñas", city: "Lisboa", uses: 90 });
    return { one, forty, three, none };
  }

  it("«Mejor valorados»: primero los de 3 o más reseñas por nota; después el resto, por usos", async () => {
    const { deps, add } = setup();
    const { one, forty, three, none } = await rated(add);
    const ids = (await listPublicPlans(deps, { ...QUERY, order: "best_rated" })).plans.map(
      (p) => p.id,
    );
    expect(ids).toEqual([forty.id, three.id, none.id, one.id]);
  });

  it("«Valoración de 4,5 o más» deja fuera los que no tienen reseñas; «Solo Plan probado», los demás", async () => {
    const { deps, add } = setup();
    const { one, forty, three } = await rated(add);
    const rating = await listPublicPlans(deps, { ...QUERY, minRating: 4.5, order: "best_rated" });
    expect(rating.plans.map((p) => p.id)).toEqual([forty.id, three.id, one.id]);
    const verified = await listPublicPlans(deps, { ...QUERY, verified: true });
    expect(verified.plans.map((p) => p.id)).toEqual([three.id]);
  });

  it("un creador oculto no sale para quien lo ocultó y sí para otra persona", async () => {
    const { deps, add, hidden } = setup();
    const anas = await add({
      title: "De Ana",
      city: "Lisboa",
      authorKind: "profile",
      authorProfileId: ANA,
    });
    const app = await add({ title: "De la app", city: "Lisboa" });
    hidden.hide(BEA, ANA);
    const forBea = await listPublicPlans(deps, QUERY, BEA);
    expect(forBea.plans.map((p) => p.id)).toEqual([app.id]);
    const forStranger = await listPublicPlans(deps, QUERY, STRANGER);
    expect(forStranger.plans.map((p) => p.id).sort()).toEqual([anas.id, app.id].sort());
    expect((await listPublicPlans(deps, QUERY, null)).plans).toHaveLength(2);
  });
});

describe("creatorStats (página del creador, fase 6b)", () => {
  const byAna = { authorKind: "profile", authorProfileId: ANA } as const;

  it("cuenta solo sus planes publicados y visibles: tarjetas, viajeros, sitios e insignias", async () => {
    const { deps, add } = setup();
    const lisboa = await add({
      ...byAna,
      title: "Lisboa",
      city: "Lisboa",
      uses: 3,
      verified: true,
    });
    const oporto = await add({ ...byAna, title: "Oporto", city: "Oporto", uses: 2 });
    // Ni el oculto, ni el retirado, ni el que no se ha publicado, ni los de otra persona.
    await add({ ...byAna, title: "Oculto", city: "Madrid", country: "ES", status: "hidden" });
    await add({
      ...byAna,
      title: "Retirado",
      city: "Roma",
      country: "IT",
      status: "removed",
      publishedVersion: 1,
    });
    await add({
      ...byAna,
      title: "Borrador",
      city: "París",
      country: "FR",
      publishedVersion: null,
    });
    await add({ authorKind: "profile", authorProfileId: BEA, title: "De Bea", city: "Faro" });
    const stats = await creatorStats(deps, ANA);
    expect(stats.plans.map((p) => p.id).sort()).toEqual([lisboa.id, oporto.id].sort());
    expect(stats.plans[0]?.author).toEqual({
      kind: "profile",
      name: "Ana Pérez",
      profileLink: { username: null, profileId: ANA },
    });
    expect(stats.counters).toEqual({ plans: 2, travelers: 5 });
    expect(stats.places).toEqual({ countries: 1, cities: 2 });
    expect(stats.verifiedTrips).toBe(1);
  });

  it("una misma ciudad en dos países cuenta dos veces; sin insignias, verifiedTrips es null", async () => {
    const { deps, add } = setup();
    await add({ ...byAna, title: "Valencia", city: "Valencia", country: "ES" });
    await add({ ...byAna, title: "Valencia VE", city: "Valencia", country: "VE" });
    await add({ ...byAna, title: "Valencia otra vez", city: "Valencia", country: "ES" });
    const stats = await creatorStats(deps, ANA);
    expect(stats.places).toEqual({ countries: 2, cities: 2 });
    expect(stats.verifiedTrips).toBeNull();
  });

  it("sin planes: todo a cero", async () => {
    const { deps } = setup();
    expect(await creatorStats(deps, STRANGER)).toEqual({
      plans: [],
      counters: { plans: 0, travelers: 0 },
      places: { countries: 0, cities: 0 },
      verifiedTrips: null,
    });
  });
});
