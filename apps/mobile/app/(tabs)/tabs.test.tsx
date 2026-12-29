import { fireEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import "../../src/lib/i18n";
import TabsLayout from "./_layout";
import Descubrir from "./descubrir";
import Guardados from "./guardados";
import MisViajes from "./mis-viajes";
import Perfil from "./perfil";

const mockSession = jest.fn();
jest.mock("../../src/features/identidad", () => ({
  useSession: () => mockSession() as unknown,
  useOptionalSession: () => mockSession() as unknown,
}));
// Los planes de Descubrir (con su react-query y su API) tienen sus propios tests: aquí, la cabecera.
jest.mock("../../src/features/planes", () => ({
  ...jest.requireActual<object>("../../src/features/planes"),
  DiscoverScreen: ({ header }: { header: unknown }) => {
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    return (
      <>
        {header as never}
        <Text>Planes de Descubrir</Text>
      </>
    );
  },
}));
jest.mock("../../src/features/guardados", () => ({
  savedTabFrom: () => "planes",
  SavedScreen: () => {
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    return <Text>Tus guardados</Text>;
  },
}));
// La cabecera de Descubrir (campana e inicial) tiene su propio test con react-query.
jest.mock("../../src/features/notificaciones", () => ({ NotificationBell: () => null }));
jest.mock("../../src/features/perfil", () => ({
  ...jest.requireActual<object>("../../src/features/perfil"),
  useProfile: () => ({ data: undefined }),
}));

const signedIn = { status: "signedIn", session: null, signIn: jest.fn(), signOut: jest.fn() };
const signedOut = { ...signedIn, status: "signedOut" };

beforeEach(() => {
  mockSession.mockReturnValue(signedIn);
});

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
    expect(screen.getByText("Planes de Descubrir")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Guardados" }));
    expect(await screen.findByText("Tus guardados")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Guardados" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it("sin cuenta la barra solo tiene Descubrir y «Entrar»", async () => {
    mockSession.mockReturnValue(signedOut);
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
    const labels = screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel as string);
    expect(labels).toEqual(["Descubrir", "Entrar"]);
    expect(screen.getByRole("tab", { name: "Descubrir" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    // Sin cuenta, la cabecera es solo la marca: ni campana ni inicial.
    expect(screen.getByText("TravelTrovel")).toBeTruthy();
  });
});
