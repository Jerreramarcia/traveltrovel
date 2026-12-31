import { tabBarClearance, TabBarClearanceProvider } from "@app/ui";
import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { MyProfileScreen } from "./MyProfileScreen";
import { profileFixture, renderApp } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(() => {
  jest.clearAllMocks();
  installFakeApi({ "GET /v1/perfil/yo": () => reply(200, profileFixture()) });
});

describe("MyProfileScreen", () => {
  it("shows the name, the handle with the city and the bio", async () => {
    await renderApp(<MyProfileScreen />);
    expect(await screen.findByText("Juanma")).toBeTruthy();
    expect(screen.getByText("@juanma · Madrid")).toBeTruthy();
    expect(screen.getByText("Me gusta viajar con un plan.")).toBeTruthy();
    // Una sola cabecera: el nombre.
    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.getByRole("header", { name: "Juanma" })).toBeTruthy();
  });

  it("«Ajustes» (the gear) and «Editar perfil» navigate to their screens", async () => {
    await renderApp(<MyProfileScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ajustes" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/ajustes");
    await fireEvent.press(screen.getByRole("button", { name: "Editar perfil" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/ajustes/editar-perfil");
  });

  it("leads to creating a plan and to my published plans", async () => {
    await renderApp(<MyProfileScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Crear un plan" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/publicar");
    await fireEvent.press(screen.getByRole("button", { name: "Mis planes publicados" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/mis-planes");
  });

  it("«Revisar planes» solo sale si la ruta da a dónde ir", async () => {
    const first = await renderApp(<MyProfileScreen />);
    await screen.findByText("Juanma");
    expect(screen.queryByRole("button", { name: "Revisar planes" })).toBeNull();
    await first.unmount();
    const onReview = jest.fn();
    await renderApp(<MyProfileScreen onReview={onReview} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Revisar planes" }));
    expect(onReview).toHaveBeenCalled();
  });

  it("«Revisar denuncias» (la bandeja) solo sale a quien la ruta da a dónde ir, junto a «Revisar planes»", async () => {
    const first = await renderApp(<MyProfileScreen />);
    await screen.findByText("Juanma");
    expect(screen.queryByRole("button", { name: "Revisar denuncias" })).toBeNull();
    await first.unmount();
    const onModerate = jest.fn();
    await renderApp(<MyProfileScreen onReview={jest.fn()} onModerate={onModerate} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Revisar denuncias" }));
    expect(onModerate).toHaveBeenCalled();
  });

  it("deja libre abajo el hueco de la barra flotante", async () => {
    await renderApp(
      <TabBarClearanceProvider value={tabBarClearance(34)}>
        <MyProfileScreen />
      </TabBarClearanceProvider>,
    );
    const scroll = await screen.findByTestId("profile-scroll");
    expect(scroll.props.contentContainerStyle).toMatchObject({
      paddingBottom: tabBarClearance(34),
    });
  });
});
