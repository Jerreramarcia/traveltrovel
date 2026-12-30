import "../../../lib/i18n";
import { myPlan, draftFixture, PLAN } from "./testing";
import { planId } from "../testing";
import { suggestCategory, suggestSummary } from "./suggestions";

const walk = (minutes: number) => ({ mode: "a pie" as const, minutes, note: null });

/** El borrador de prueba con el tramo de la primera parada puesto. */
const walking = (minutes: number) => {
  const draft = draftFixture();
  const first = draft.itinerary[0]?.stops[0];
  if (first) first.travelToNext = walk(minutes);
  return draft;
};

const named = (...names: string[]) => {
  const draft = draftFixture({ city: "Kioto" });
  const [stop] = draft.itinerary[0]?.stops ?? [];
  draft.itinerary = [
    {
      day: 1,
      title: "Día 1",
      excursion: null,
      stops: stop ? names.map((name, id) => ({ ...stop, id: String(id), name })) : [],
    },
  ];
  return draft;
};

describe("suggestSummary", () => {
  it("cuenta las paradas, dice el destino y las nombra", () => {
    expect(suggestSummary(named("Nishiki", "Yasaka", "Pontocho"))).toBe(
      "3 paradas en Kioto: Nishiki, Yasaka y Pontocho.",
    );
    expect(suggestSummary(named("Santuario Yasaka", "Pontocho"))).toBe(
      "2 paradas en Kioto: Santuario Yasaka y Pontocho.",
    );
  });

  it("delante de «i» o «hi» la «y» pasa a «e», salvo delante de «hi» + vocal", () => {
    expect(suggestSummary(named("Gion", "Iglesia"))).toBe("2 paradas en Kioto: Gion e Iglesia.");
    expect(suggestSummary(named("Santuario Yasaka", "hipódromo"))).toBe(
      "2 paradas en Kioto: Santuario Yasaka e hipódromo.",
    );
    expect(suggestSummary(named("Santuario Yasaka", "Hielo Azul"))).toBe(
      "2 paradas en Kioto: Santuario Yasaka y Hielo Azul.",
    );
    expect(suggestSummary(named("Nishiki", "Hiato"))).toBe("2 paradas en Kioto: Nishiki y Hiato.");
    expect(suggestSummary(named("Nishiki", "Hioides"))).toBe(
      "2 paradas en Kioto: Nishiki y Hioides.",
    );
    expect(suggestSummary(named("Nishiki", "Hiuma"))).toBe("2 paradas en Kioto: Nishiki y Hiuma.");
  });

  it("con muchas nombra tres y cuenta el resto", () => {
    expect(suggestSummary(named("Uno", "Dos", "Tres", "Cuatro", "Cinco"))).toBe(
      "5 paradas en Kioto: Uno, Dos, Tres y 2 más.",
    );
  });

  it("sin destino no lo inventa", () => {
    const draft = named("Nishiki", "Santuario Yasaka");
    delete draft.city;
    expect(suggestSummary(draft)).toBe("2 paradas: Nishiki y Santuario Yasaka.");
  });

  it("si no llega a 20 caracteres, o no hay paradas, se queda vacío", () => {
    const short = named("Gion");
    delete short.city;
    expect(suggestSummary(short)).toBe("");
    expect(suggestSummary(named())).toBe("");
  });
});

describe("suggestCategory", () => {
  const plans = [
    myPlan({ id: planId(2), categories: ["gastronomia", "cultura"] }),
    myPlan({ id: planId(3), categories: ["cultura"] }),
  ];

  it("con todos los tramos a pie y cortos, «A pie»", () => {
    expect(suggestCategory(walking(12), undefined)).toBe("a-pie");
    expect(suggestCategory(walking(20), plans)).toBe("a-pie");
  });

  it("si no, la que más se repite en mis otros planes", () => {
    expect(suggestCategory(walking(45), plans)).toBe("cultura");
    expect(suggestCategory(draftFixture(), plans)).toBe("cultura");
  });

  it("sin ninguna regla, ninguna", () => {
    expect(suggestCategory(draftFixture(), undefined)).toBeNull();
    expect(suggestCategory(draftFixture(), [])).toBeNull();
    expect(
      suggestCategory(draftFixture(), [myPlan({ id: PLAN, categories: ["familia"] })]),
    ).toBeNull();
    expect(suggestCategory(walking(45), [])).toBeNull();
  });
});
