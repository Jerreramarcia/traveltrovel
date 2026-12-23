import { fireEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import "../../src/lib/i18n";
import TabsLayout from "./_layout";
import Descubrir from "./descubrir";
import Guardados from "./guardados";
import MisViajes from "./mis-viajes";
import Perfil from "./perfil";

jest.mock("../../src/features/identidad", () => ({
  useSession: () => ({ status: "signedIn", session: null, signIn: jest.fn(), signOut: jest.fn() }),
}));
// La cabecera de Descubrir (campana e inicial) tiene su propio test con react-query.
jest.mock("../../src/features/notificaciones", () => ({ NotificationBell: () => null }));
jest.mock("../../src/features/perfil", () => ({
  ...jest.requireActual<object>("../../src/features/perfil"),
  useProfile: () => ({ data: undefined }),
}));

describe("tabs layout", () => {
  it("shows the four tabs in order: Descubrir, Guardados, Mis viajes, Perfil", async () => {
    await renderRouter(
      {
        "(tabs)/_layout": TabsLayout,
        "(tabs)/descubrir": Descubrir,
        "(tabs)/guardados": Guardados,
        "(tabs)/mis-viajes": MisViajes,
        "(tabs)/perfil": Perfil,
      },
      { initialUrl: "/descubrir" },
    );
    // Las pestañas de la barra, en el orden en que se pintan.
    const labels = screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel as string);
    expect(labels).toEqual(["Descubrir", "Guardados", "Mis viajes", "Perfil"]);
    // Solo icono: el nombre de cada pestaña no se pinta como texto.
    for (const label of labels) expect(screen.queryByText(label)).toBeNull();
  });

  it("pulsar una pestaña navega a su pantalla y la marca como seleccionada", async () => {
    await renderRouter(
      {
        "(tabs)/_layout": TabsLayout,
        "(tabs)/descubrir": Descubrir,
        "(tabs)/guardados": Guardados,
        "(tabs)/mis-viajes": MisViajes,
        "(tabs)/perfil": Perfil,
      },
      { initialUrl: "/descubrir" },
    );
    expect(screen.getByText("Descubrir llegará muy pronto.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Guardados" }));
    expect(await screen.findByText("Guardados llegará muy pronto.")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Guardados" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
  });
});
