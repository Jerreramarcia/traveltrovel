import { afterEach, describe, expect, it } from "vitest";
import { nextTestId } from "../testing/fixtures.js";
import type { SearchDocument, SearchIndex } from "./search-index.js";

type Subject = { index: SearchIndex; cleanup(): Promise<void> };

const doc = (overrides: Partial<SearchDocument> = {}): SearchDocument => ({
  title: "Lisboa en 3 días: miradouros, tascas y Sintra",
  city: "Lisboa",
  country: "PT",
  summary: "Belém a primera hora y el río hasta la vieja Madragoa.",
  stopNames: ["Mosteiro dos Jerónimos", "Torre de Belém"],
  categories: ["cultura", "gastronomia"],
  days: 3,
  featured: false,
  uses: 0,
  publishedAt: new Date("2026-12-20T10:00:00.000Z"),
  verified: false,
  ratingAvg: null,
  ratingCount: 0,
  authorProfileId: null,
  ...overrides,
});

/** La misma batería para cada implementación de `SearchIndex`. */
export function describeSearchIndexContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`SearchIndex contract (${name})`, () => {
    let subject: Subject | undefined;
    const make = async () => {
      subject = await makeSubject();
      return subject.index;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    /** Cuatro planes: Lisboa (3 días), Kioto (4), Roma (4) y Nueva York (5). */
    async function seeded() {
      const index = await make();
      const ids = {
        lisboa: nextTestId(),
        kioto: nextTestId(),
        roma: nextTestId(),
        ny: nextTestId(),
      };
      await index.upsert(ids.lisboa, doc());
      await index.upsert(
        ids.kioto,
        doc({
          title: "Kioto en 4 días: templos al alba y barrios de siempre",
          city: "Kioto",
          country: "JP",
          summary: "Fushimi Inari antes de que lleguen los grupos.",
          stopNames: ["Fushimi Inari Taisha", "Kinkaku-ji"],
          categories: ["cultura", "a-pie"],
          days: 4,
          uses: 5,
        }),
      );
      await index.upsert(
        ids.roma,
        doc({
          title: "Roma en 4 días: ruinas, trattorie y Orvieto",
          city: "Roma",
          country: "IT",
          summary: "Del Foro a las trattorie del Trastevere.",
          stopNames: ["Colosseo", "La Carbonara"],
          categories: ["gastronomia", "escapadas"],
          days: 4,
          featured: true,
          uses: 9,
        }),
      );
      await index.upsert(
        ids.ny,
        doc({
          title: "Nueva York en 5 días",
          city: "Nueva York",
          country: "US",
          summary: "Manhattan, Brooklyn y Queens.",
          stopNames: ["Central Park", "Brooklyn Bridge"],
          categories: ["cultura"],
          days: 5,
          uses: 2,
        }),
      );
      return { index, ids };
    }

    it.each(["lisboa", "LISBOA", "Lisbóa"])("encuentra el plan de Lisboa con «%s»", async (q) => {
      const { index, ids } = await seeded();
      const result = await index.search({ q, limit: 20 });
      expect(result.ids).toEqual([ids.lisboa]);
      expect(result.nextCursor).toBeNull();
    });

    it("encuentra un plan por el nombre de una parada", async () => {
      const index = await make();
      const id = nextTestId();
      await index.upsert(
        id,
        doc({ title: "Lisboa en 3 días", stopNames: ["Miradouro da Senhora do Monte"] }),
      );
      expect((await index.search({ q: "miradouro", limit: 20 })).ids).toEqual([id]);
    });

    it("busca por título, ciudad, país y resumen", async () => {
      const { index, ids } = await seeded();
      expect((await index.search({ q: "trattorie", limit: 20 })).ids).toContain(ids.roma);
      expect((await index.search({ q: "Fushimi", limit: 20 })).ids).toEqual([ids.kioto]);
      expect((await index.search({ q: "brooklyn", limit: 20 })).ids).toEqual([ids.ny]);
    });

    it("pone antes el título que el nombre de una parada", async () => {
      const index = await make();
      const inStop = nextTestId();
      const inTitle = nextTestId();
      await index.upsert(
        inStop,
        doc({ title: "Otra ciudad", city: "Oporto", summary: "Vinos.", stopNames: ["Mirador"] }),
      );
      await index.upsert(
        inTitle,
        doc({
          title: "Mirador y vinos",
          city: "Oporto",
          summary: "Vinos.",
          stopNames: ["Ribeira"],
        }),
      );
      expect((await index.search({ q: "mirador", limit: 20 })).ids).toEqual([inTitle, inStop]);
    });

    it("encuentra Kioto escribiendo «kyoto» por el parecido de la ciudad", async () => {
      const { index, ids } = await seeded();
      expect((await index.search({ q: "kyoto", limit: 20 })).ids).toEqual([ids.kioto]);
    });

    it("no devuelve nada si nada coincide", async () => {
      const { index } = await seeded();
      expect(await index.search({ q: "reikiavik", limit: 20 })).toEqual({
        ids: [],
        nextCursor: null,
      });
    });

    it("filtra por duración: 4+ deja fuera los de 3 días", async () => {
      const { index, ids } = await seeded();
      const four = await index.search({ duration: "4+", limit: 20 });
      expect([...four.ids].sort()).toEqual([ids.kioto, ids.roma, ids.ny].sort());
      expect((await index.search({ duration: "3", limit: 20 })).ids).toEqual([ids.lisboa]);
      expect((await index.search({ duration: "4+", q: "lisboa", limit: 20 })).ids).toEqual([]);
    });

    it("filtra por categoría (basta con una) y por destacados", async () => {
      const { index, ids } = await seeded();
      const food = await index.search({ categories: ["gastronomia"], limit: 20 });
      expect([...food.ids].sort()).toEqual([ids.lisboa, ids.roma].sort());
      const both = await index.search({ categories: ["a-pie", "escapadas"], limit: 20 });
      expect([...both.ids].sort()).toEqual([ids.kioto, ids.roma].sort());
      expect((await index.search({ featured: true, limit: 20 })).ids).toEqual([ids.roma]);
      expect((await index.search({ featured: false, limit: 20 })).ids).not.toContain(ids.roma);
    });

    it("sin texto ordena por usos y luego el más reciente", async () => {
      const index = await make();
      const [a, b, c, d] = [nextTestId(), nextTestId(), nextTestId(), nextTestId()] as [
        string,
        string,
        string,
        string,
      ];
      await index.upsert(a, doc({ uses: 1, publishedAt: new Date("2026-12-01T00:00:00Z") }));
      await index.upsert(b, doc({ uses: 5, publishedAt: new Date("2026-11-01T00:00:00Z") }));
      await index.upsert(c, doc({ uses: 1, publishedAt: new Date("2026-12-10T00:00:00Z") }));
      await index.upsert(d, doc({ uses: 0, publishedAt: new Date("2026-12-20T00:00:00Z") }));
      expect((await index.search({ limit: 20 })).ids).toEqual([b, c, a, d]);
    });

    it("pagina con el cursor sin repetir ni saltarse planes", async () => {
      const index = await make();
      const ids = [nextTestId(), nextTestId(), nextTestId(), nextTestId(), nextTestId()];
      for (const [i, id] of ids.entries()) await index.upsert(id, doc({ uses: 10 - i }));
      const first = await index.search({ limit: 2 });
      expect(first.ids).toEqual(ids.slice(0, 2));
      expect(first.nextCursor).not.toBeNull();
      const second = await index.search({ limit: 2, cursor: first.nextCursor as string });
      expect(second.ids).toEqual(ids.slice(2, 4));
      const third = await index.search({ limit: 2, cursor: second.nextCursor as string });
      expect(third).toEqual({ ids: [ids[4]], nextCursor: null });
    });

    it("upsert reemplaza el documento y remove lo quita", async () => {
      const index = await make();
      const id = nextTestId();
      await index.upsert(id, doc());
      await index.upsert(id, doc({ title: "Sevilla", city: "Sevilla", stopNames: [] }));
      expect((await index.search({ q: "lisboa", limit: 20 })).ids).toEqual([]);
      expect((await index.search({ q: "sevilla", limit: 20 })).ids).toEqual([id]);
      await index.remove(id);
      expect((await index.search({ limit: 20 })).ids).toEqual([]);
      // Quitar lo que no está no falla.
      await index.remove(id);
    });

    /** 5,0 con 1 reseña, 4,8 con 40, 4,6 con 3 (verificado) y sin reseñas con 90 usos. */
    async function rated() {
      const index = await make();
      const ids = {
        one: nextTestId(),
        forty: nextTestId(),
        three: nextTestId(),
        none: nextTestId(),
      };
      await index.upsert(ids.one, doc({ ratingAvg: 5, ratingCount: 1, uses: 2 }));
      await index.upsert(ids.forty, doc({ ratingAvg: 4.8, ratingCount: 40, uses: 50 }));
      await index.upsert(
        ids.three,
        doc({ ratingAvg: 4.6, ratingCount: 3, uses: 4, verified: true }),
      );
      await index.upsert(ids.none, doc({ uses: 90 }));
      return { index, ids };
    }

    it("«Mejor valorados»: 3 o más reseñas por nota y número; después el resto, por usos", async () => {
      const { index, ids } = await rated();
      expect((await index.search({ order: "best_rated", limit: 20 })).ids).toEqual([
        ids.forty,
        ids.three,
        ids.none,
        ids.one,
      ]);
      // Con la misma nota, primero la de más reseñas.
      const more = nextTestId();
      await index.upsert(more, doc({ ratingAvg: 4.6, ratingCount: 7, uses: 0 }));
      expect((await index.search({ order: "best_rated", limit: 20 })).ids.slice(0, 3)).toEqual([
        ids.forty,
        more,
        ids.three,
      ]);
      // Con texto también manda la nota.
      expect((await index.search({ q: "lisboa", order: "best_rated", limit: 2 })).ids).toEqual([
        ids.forty,
        more,
      ]);
    });

    it("filtra por nota mínima (con al menos una reseña) y por «Plan probado»", async () => {
      const { index, ids } = await rated();
      const good = await index.search({ minRating: 4.5, limit: 20 });
      expect([...good.ids].sort()).toEqual([ids.one, ids.forty, ids.three].sort());
      expect((await index.search({ minRating: 4.9, limit: 20 })).ids).toEqual([ids.one]);
      expect((await index.search({ verified: true, limit: 20 })).ids).toEqual([ids.three]);
    });

    it("deja fuera a los autores que se le piden", async () => {
      const index = await make();
      const [ana, bea] = [nextTestId(), nextTestId()];
      const [a, b, app] = [nextTestId(), nextTestId(), nextTestId()];
      await index.upsert(a, doc({ authorProfileId: ana, uses: 3 }));
      await index.upsert(b, doc({ authorProfileId: bea, uses: 2 }));
      await index.upsert(app, doc({ uses: 1 }));
      expect((await index.search({ excludeAuthors: [ana], limit: 20 })).ids).toEqual([b, app]);
      expect((await index.search({ excludeAuthors: [ana, bea], limit: 20 })).ids).toEqual([app]);
      expect((await index.search({ excludeAuthors: [], limit: 20 })).ids).toEqual([a, b, app]);
    });

    it("trata como texto lo que parece sintaxis de búsqueda", async () => {
      const { index } = await seeded();
      for (const q of ["lisboa & !", "'", "a | b", "lisboa:*", "((", "-"]) {
        await expect(index.search({ q, limit: 20 })).resolves.toBeDefined();
      }
    });
  });
}
