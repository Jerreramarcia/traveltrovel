import { fireEvent, render, screen } from "@testing-library/react-native";
import { TabBar, type TabBarProps } from "./TabBar";
import { layout } from "./tokens";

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

  it("suma el margen inferior del área segura", async () => {
    await render(<TabBar {...props({ bottomInset: 34 })} />);
    const bar = screen.toJSON() as unknown as {
      props: { accessibilityRole: string; style: object[] };
    };
    expect(bar.props.accessibilityRole).toBe("tablist");
    const style = Object.assign({}, ...bar.props.style) as object;
    expect(style).toMatchObject({ paddingBottom: 34, minHeight: layout.tabBar });
  });
});
