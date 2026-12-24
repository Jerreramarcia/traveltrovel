import { tabBarClearance, TabBarClearanceProvider, useTabBarClearance } from "@app/ui";
import { render, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import "../../src/lib/i18n";
import { useSession } from "../../src/features/identidad";
import TabsLayout from "./_layout";
import Guardados from "./guardados";
import MisViajes from "./mis-viajes";
import Perfil from "./perfil";

jest.mock("../../src/features/identidad", () => ({
  useSession: jest.fn(),
  useOptionalSession: () => null,
}));
jest.mock("../../src/features/planes", () => ({
  ...jest.requireActual<object>("../../src/features/planes"),
  DiscoverScreen: () => null,
}));
jest.mock("../../src/features/viajes", () => ({ TripsListScreen: () => null }));
jest.mock("../../src/features/perfil", () => ({
  MyProfileScreen: () => null,
  useProfile: () => ({ data: undefined }),
}));
jest.mock("../../src/features/notificaciones", () => ({ NotificationBell: () => null }));
jest.mock("expo-router", () => ({
  ...jest.requireActual<object>("expo-router"),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual<object>("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 34 }),
}));

const setStatus = (status: "signedIn" | "signedOut") =>
  jest.mocked(useSession).mockReturnValue({
    status,
    session: null,
    signIn: jest.fn(),
    signOut: jest.fn(),
  });

const flat = (style: unknown) =>
  Object.assign({}, ...([style].flat(Infinity) as object[]).filter(Boolean)) as {
    paddingBottom?: number;
  };

function inClearance(ui: React.ReactElement) {
  return render(
    <TabBarClearanceProvider value={tabBarClearance(34)}>{ui}</TabBarClearanceProvider>,
  );
}

describe("hueco de la barra flotante en las pantallas de pestaña", () => {
  // El de Descubrir se comprueba con la pantalla real en `features/planes`.
  it("Guardados lo deja libre abajo", async () => {
    setStatus("signedIn");
    for (const Screen of [Guardados]) {
      const view = await inClearance(<Screen />);
      const root = screen.toJSON() as unknown as { props: { style: unknown } };
      expect(flat(root.props.style).paddingBottom).toBe(tabBarClearance(34));
      await view.unmount();
    }
  });

  it("Mis viajes y Perfil sin sesión lo dejan libre abajo", async () => {
    setStatus("signedOut");
    for (const Screen of [MisViajes, Perfil]) {
      const view = await inClearance(<Screen />);
      expect(flat(screen.getByTestId("signed-out").props.style).paddingBottom).toBe(
        tabBarClearance(34),
      );
      await view.unmount();
    }
  });
});

describe("(tabs)/_layout", () => {
  it("da a las pantallas el hueco calculado con el área segura real", async () => {
    setStatus("signedIn");
    function Probe() {
      return <Text>{`hueco ${String(useTabBarClearance())}`}</Text>;
    }
    await renderRouter(
      { "(tabs)/_layout": TabsLayout, "(tabs)/descubrir": Probe },
      { initialUrl: "/descubrir" },
    );
    expect(screen.getByText(`hueco ${String(tabBarClearance(34))}`)).toBeTruthy();
  });
});
