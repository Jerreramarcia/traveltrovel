import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { TabBar, tabBarClearance, type TabBarProps } from "./TabBar";
import { colors, layout, spacing } from "./tokens";

function props(over: Partial<TabBarProps> = {}): TabBarProps {
  return {
    state: {
      index: 2,
      routes: [
        { key: "d", name: "descubrir" },
        { key: "g", name: "guardados" },
        { key: "m", name: "mis-viajes" },
      ],
    },
    descriptors: {
      d: { options: { title: "Descubrir" } },
      g: { options: { title: "Guardados" } },
      m: { options: { title: "Mis viajes" } },
    },
    emitter: { emit: jest.fn(() => ({ defaultPrevented: false })) },
    navigateToTab: jest.fn(),
    icons: { descubrir: "compass", guardados: "bookmark", "mis-viajes": "suitcase" },
    bottomInset: 0,
    ...over,
  };
}

describe("TabBar", () => {
  it("navega a la pestaña pulsada", async () => {
    const p = props();
    await render(<TabBar {...p} />);
    await fireEvent.press(screen.getByRole("tab", { name: "Guardados" }));
    expect(p.emitter.emit).toHaveBeenCalledWith({
      type: "tabPress",
      target: "g",
      canPreventDefault: true,
    });
    expect(p.navigateToTab).toHaveBeenCalledWith("g");
  });

  it("marca como seleccionada la pestaña activa y no navega al pulsarla", async () => {
    const p = props();
    await render(<TabBar {...p} />);
    const active = screen.getByRole("tab", { name: "Mis viajes" });
    expect(active.props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole("tab", { name: "Descubrir" }).props.accessibilityState).toMatchObject({
      selected: false,
    });
    await fireEvent.press(active);
    expect(p.navigateToTab).not.toHaveBeenCalled();
  });

  it("no navega si el evento tabPress se cancela", async () => {
    const p = props({
      emitter: { emit: jest.fn(() => ({ defaultPrevented: true })) },
    });
    await render(<TabBar {...p} />);
    await fireEvent.press(screen.getByRole("tab", { name: "Descubrir" }));
    expect(p.navigateToTab).not.toHaveBeenCalled();
  });

  it("flota sobre el margen inferior del área segura, con márgenes laterales", async () => {
    await render(<TabBar {...props({ bottomInset: 34 })} />);
    const bar = screen.toJSON() as unknown as {
      props: { accessibilityRole: string; style: object[] };
    };
    expect(bar.props.accessibilityRole).toBe("tablist");
    const style = Object.assign({}, ...bar.props.style) as object;
    expect(style).toMatchObject({
      position: "absolute",
      bottom: 34 + spacing.sm2,
      left: spacing.lg3,
      right: spacing.lg3,
      minHeight: layout.tabCapsule,
    });
  });

  it("resalta con una píldora solo la pestaña activa y todas miden 44 o más", async () => {
    await render(<TabBar {...props()} />);
    const flat = (style: unknown) =>
      Object.assign({}, ...([style].flat(Infinity) as object[]).filter(Boolean)) as Record<
        string,
        unknown
      >;
    const tint = (name: string) => {
      const pill = screen.getByRole("tab", { name }).children[0] as unknown as {
        props: { style: unknown };
      };
      return flat(pill.props.style).backgroundColor;
    };
    expect(tint("Mis viajes")).toBe(colors.accentLight);
    expect(tint("Guardados")).toBeUndefined();
    for (const name of ["Descubrir", "Guardados", "Mis viajes"]) {
      expect(flat(screen.getByRole("tab", { name }).props.style).minHeight).toBeGreaterThanOrEqual(
        44,
      );
    }
  });

  it("tabBarClearance suma cápsula, separación, área segura y aire", () => {
    expect(tabBarClearance(34)).toBe(layout.tabCapsule + spacing.sm2 + 34 + spacing.lg);
  });

  it("no pinta el texto de las pestañas: solo icono con su nombre accesible", async () => {
    await render(<TabBar {...props()} />);
    expect(screen.queryByText("Guardados")).toBeNull();
    expect(screen.queryByText("Mis viajes")).toBeNull();
    expect(screen.getByRole("tab", { name: "Guardados" })).toBeTruthy();
  });

  it("con showLabels pinta el título de cada pestaña y la elegida va en accent", async () => {
    const names = ["index", "hoy", "cartera", "gastos"];
    const titles = ["Plan", "Hoy", "Cartera", "Gastos"];
    await render(
      <TabBar
        {...props({
          state: { index: 1, routes: names.map((name) => ({ key: name, name })) },
          descriptors: Object.fromEntries(
            names.map((name, i) => [name, { options: { title: titles[i] ?? name } }]),
          ),
          showLabels: true,
        })}
      />,
    );
    const color = (title: string) =>
      (StyleSheet.flatten(screen.getByText(title).props.style as object) as { color: string })
        .color;
    expect(color("Hoy")).toBe(colors.accent);
    for (const title of ["Plan", "Cartera", "Gastos"]) {
      expect(color(title)).toBe(colors.textSecondary);
    }
  });

  it("docked: a full-width bar of 76 on the bottom edge, with top border and labels", async () => {
    const names = ["index", "hoy", "cartera", "gastos"];
    const titles = ["Plan", "Hoy", "Cartera", "Gastos"];
    await render(
      <TabBar
        {...props({
          state: { index: 0, routes: names.map((name) => ({ key: name, name })) },
          descriptors: Object.fromEntries(
            names.map((name, i) => [name, { options: { title: titles[i] ?? name } }]),
          ),
          bottomInset: 34,
          showLabels: true,
          variant: "docked",
        })}
      />,
    );
    const bar = screen.toJSON() as unknown as { props: { style: object[] } };
    const style = StyleSheet.flatten(bar.props.style) as Record<string, unknown>;
    expect(style).toMatchObject({
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      minHeight: layout.tabDocked + 34,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.white,
    });
    expect(style.borderRadius).toBeUndefined();
    for (const title of titles) expect(screen.getByText(title)).toBeTruthy();
  });

  it("tabBarClearance of the docked bar: its height, the safe area and some air", () => {
    expect(tabBarClearance(34, "docked")).toBe(layout.tabDocked + 34 + spacing.lg);
  });
});
