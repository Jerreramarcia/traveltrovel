import { monthWeeks, toIso } from "./calendar";

const cells = (year: number, month: number) => monthWeeks({ year, month }).flat();

describe("monthWeeks", () => {
  it("febrero de 2028 (bisiesto) tiene 29 días", () => {
    const days = cells(2028, 1).filter((cell) => cell !== null);
    expect(days).toHaveLength(29);
    expect(days.at(-1)).toBe("2028-02-29");
  });

  it("febrero de 2027 tiene 28 días", () => {
    expect(cells(2027, 1).filter((cell) => cell !== null)).toHaveLength(28);
  });

  it("un mes que empieza en domingo deja seis huecos antes del día 1", () => {
    // El 1 de febrero de 2026 es domingo.
    const weeks = monthWeeks({ year: 2026, month: 1 });
    expect(weeks[0]?.slice(0, 6)).toEqual(Array(6).fill(null));
    expect(weeks[0]?.[6]).toBe(toIso(2026, 1, 1));
  });

  it("un mes que empieza en lunes no deja huecos", () => {
    // El 1 de febrero de 2027 es lunes.
    expect(monthWeeks({ year: 2027, month: 1 })[0]?.[0]).toBe("2027-02-01");
  });

  it("todas las semanas tienen siete casillas", () => {
    for (const week of monthWeeks({ year: 2026, month: 9 })) expect(week).toHaveLength(7);
  });
});
