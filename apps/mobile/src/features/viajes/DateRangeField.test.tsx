import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import "../../lib/i18n";
import { CELL_HIT_SLOP, DateRangeField, styles } from "./DateRangeField";

function Harness({
  initial = ["", ""],
  onChange,
}: {
  initial?: [string, string];
  onChange?: jest.Mock;
}) {
  const [range, setRange] = useState(initial);
  return (
    <DateRangeField
      initialMonth="2027-02-01"
      start={range[0]}
      end={range[1]}
      onChange={(start, end) => {
        onChange?.(start, end);
        setRange([start, end]);
      }}
    />
  );
}

// Febrero de 2027 empieza en lunes: el 14 es domingo.
const FEB = ["", ""] as [string, string];
const day = (label: RegExp) => screen.getByRole("button", { name: label });
const flat = (style: unknown) =>
  Object.assign({}, ...([style].flat(Infinity) as object[]).filter(Boolean)) as Record<
    string,
    unknown
  >;

describe("DateRangeField", () => {
  it("el primer toque es la ida y el segundo la vuelta", async () => {
    const onChange = jest.fn();
    await render(<Harness onChange={onChange} />);
    await fireEvent.press(day(/^domingo 14 de febrero de 2027/));
    expect(onChange).toHaveBeenLastCalledWith("2027-02-14", "");
    await fireEvent.press(day(/^miércoles 17 de febrero de 2027/));
    expect(onChange).toHaveBeenLastCalledWith("2027-02-14", "2027-02-17");
  });

  it("un segundo toque anterior a la ida la cambia de día", async () => {
    const onChange = jest.fn();
    await render(<Harness initial={["2027-02-14", ""]} onChange={onChange} />);
    await fireEvent.press(day(/^lunes 8 de febrero de 2027/));
    expect(onChange).toHaveBeenLastCalledWith("2027-02-08", "");
  });

  it("con ida y vuelta elegidas, un toque empieza otra selección", async () => {
    const onChange = jest.fn();
    await render(<Harness initial={["2027-02-14", "2027-02-17"]} onChange={onChange} />);
    await fireEvent.press(day(/^jueves 25 de febrero de 2027/));
    expect(onChange).toHaveBeenLastCalledWith("2027-02-25", "");
  });

  it("la misma ida y vuelta en un día es posible", async () => {
    const onChange = jest.fn();
    await render(<Harness initial={["2027-02-14", ""]} onChange={onChange} />);
    await fireEvent.press(day(/^domingo 14 de febrero de 2027/));
    expect(onChange).toHaveBeenLastCalledWith("2027-02-14", "2027-02-14");
  });

  it("marca ida, vuelta y los días del rango en la etiqueta y en el estado", async () => {
    await render(<Harness initial={["2027-02-14", "2027-02-17"]} />);
    const start = day(/^domingo 14 de febrero de 2027, ida$/);
    const within = day(/^lunes 15 de febrero de 2027, en el rango$/);
    const end = day(/^miércoles 17 de febrero de 2027, vuelta$/);
    for (const marked of [start, within, end]) {
      expect(marked.props.accessibilityState).toMatchObject({ selected: true });
    }
    expect(day(/^jueves 18 de febrero de 2027$/).props.accessibilityState).toMatchObject({
      selected: false,
    });
    expect(flat(within.props.style).backgroundColor).toBe(flat(styles.within).backgroundColor);
    expect(flat(start.props.style).backgroundColor).toBe(flat(styles.edge).backgroundColor);
  });

  it("navega entre meses con los botones etiquetados", async () => {
    await render(<Harness initial={["2027-02-14", ""]} />);
    expect(screen.getByTestId("range-month").props.children).toBe("Febrero 2027");
    await fireEvent.press(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(screen.getByTestId("range-month").props.children).toBe("Marzo 2027");
    await fireEvent.press(screen.getByRole("button", { name: "Mes anterior" }));
    await fireEvent.press(screen.getByRole("button", { name: "Mes anterior" }));
    expect(screen.getByTestId("range-month").props.children).toBe("Enero 2027");
    await fireEvent.press(screen.getByRole("button", { name: "Mes anterior" }));
    expect(screen.getByTestId("range-month").props.children).toBe("Diciembre 2026");
  });

  it("muestra las noches cuando hay ida y vuelta, y las tarjetas Ida y Vuelta", async () => {
    await render(<Harness initial={["2027-02-14", ""]} />);
    expect(screen.queryByText(/noche/)).toBeNull();
    expect(screen.getByLabelText("Ida, Dom 14 feb")).toBeTruthy();
    expect(screen.getByLabelText("Vuelta, Elige una fecha")).toBeTruthy();
    await fireEvent.press(day(/^miércoles 17 de febrero de 2027/));
    expect(screen.getByText("3 noches")).toBeTruthy();
    expect(screen.getByLabelText("Vuelta, Mié 17 feb")).toBeTruthy();
  });

  it("las casillas y los botones de mes miden 44 o más", async () => {
    await render(<Harness initial={FEB} />);
    const min = (el: { props: object }) =>
      flat((el.props as { style: unknown }).style).minHeight as number;
    expect(min(screen.getByRole("button", { name: "Mes siguiente" }))).toBeGreaterThanOrEqual(44);
    const [firstDay] = screen.getAllByRole("button", { name: /de \d{4}$/ });
    expect(firstDay).toBeDefined();
    expect(min(firstDay as { props: object })).toBeGreaterThanOrEqual(44);
  });

  it("con 320 de ancho cada columna más su hitSlop llega a 44", () => {
    // 320 de pantalla, 2 x 20 de margen de la pantalla y 2 x 12 de relleno del calendario.
    const column = (320 - 2 * 20 - 2 * 12) / 7;
    expect(column + CELL_HIT_SLOP.left + CELL_HIT_SLOP.right).toBeGreaterThanOrEqual(44);
  });

  it("las casillas llevan el hitSlop y las iniciales de los días no se anuncian", async () => {
    await render(<Harness initial={["2027-02-14", ""]} />);
    expect(day(/^lunes 8 de febrero de 2027/).props.hitSlop).toEqual(CELL_HIT_SLOP);
    expect(screen.queryByText("X")).toBeNull();
    expect(screen.getByText("X", { includeHiddenElements: true })).toBeTruthy();
  });

  it("un viaje de un solo día no dice «0 noches»", async () => {
    await render(<Harness initial={["2027-02-14", ""]} />);
    await fireEvent.press(day(/^domingo 14 de febrero de 2027/));
    expect(screen.queryByText(/0 noches/)).toBeNull();
    expect(screen.getByText("Viaje de un día")).toBeTruthy();
  });
});
