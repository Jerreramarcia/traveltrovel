import { renderRouter, screen, within } from "expo-router/testing-library";
import "../../src/lib/i18n";
import TabsLayout from "./_layout";
import Descubrir from "./descubrir";
import Guardados from "./guardados";
import MisViajes from "./mis-viajes";
import Perfil from "./perfil";

jest.mock("../../src/features/identidad", () => ({
  useSession: () => ({ status: "signedIn", session: null, signIn: jest.fn(), signOut: jest.fn() }),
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
    // Los botones de la barra de pestañas, en el orden en que se pintan.
    const labels = screen
      .getAllByRole("button")
      .map((tab) => within(tab).getByText(/\S/).props.children as string);
    expect(labels).toEqual(["Descubrir", "Guardados", "Mis viajes", "Perfil"]);
  });
});
