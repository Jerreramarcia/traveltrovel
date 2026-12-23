import {
  dayLabel,
  detailWhen,
  fromInputDate,
  fromInputTime,
  listWhen,
  rangeLabel,
  toInputDate,
} from "./bookingDates";

describe("fechas de las reservas", () => {
  it("nombra el día sin pasar por la zona del móvil", () => {
    expect(dayLabel("2030-10-14")).toBe("Lun 14 oct");
    expect(dayLabel("2030-10-20")).toBe("Dom 20 oct");
  });

  it("da el rango sin año", () => {
    expect(rangeLabel("2030-10-14", "2030-10-17")).toBe("14–17 oct");
    expect(rangeLabel("2030-10-30", "2030-11-02")).toBe("30 oct – 2 nov");
    expect(rangeLabel("2030-12-30", "2031-01-02")).toBe("30 dic – 2 ene");
  });

  it("en la lista, el rango si dura varios días y si no la hora", () => {
    const base = { startDate: "2030-10-14", startTime: "07:40", endDate: null };
    expect(listWhen(base)).toBe("07:40");
    expect(listWhen({ ...base, endDate: "2030-10-17" })).toBe("14–17 oct");
    expect(listWhen({ ...base, endDate: "2030-10-14" })).toBe("07:40");
    expect(listWhen({ ...base, startTime: null })).toBeNull();
  });

  it("en el detalle, inicio y fin con su hora", () => {
    const base = { startDate: "2030-10-14", startTime: "07:40", endDate: null, endTime: null };
    expect(detailWhen(base)).toBe("Lun 14 oct · 07:40");
    expect(detailWhen({ ...base, endTime: "09:10" })).toBe("Lun 14 oct · 07:40 – 09:10");
    expect(detailWhen({ ...base, startTime: null, endDate: "2030-10-17", endTime: "11:00" })).toBe(
      "Lun 14 oct – Jue 17 oct · 11:00",
    );
  });

  it("lee y escribe las fechas y horas del formulario", () => {
    expect(toInputDate("2030-10-04")).toBe("04/10/2030");
    expect(fromInputDate("4/10/2030")).toBe("2030-10-04");
    expect(fromInputDate("31/02/2030")).toBeNull();
    expect(fromInputDate("2030-10-04")).toBeNull();
    expect(fromInputTime("9:05")).toBe("09:05");
    expect(fromInputTime("24:00")).toBeNull();
    expect(fromInputTime("ayer")).toBeNull();
  });
});
