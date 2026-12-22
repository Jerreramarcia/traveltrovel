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
  });

  it("«Ajustes» (the gear) and «Editar perfil» navigate to their screens", async () => {
    await renderApp(<MyProfileScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ajustes" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/ajustes");
    await fireEvent.press(screen.getByRole("button", { name: "Editar perfil" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/ajustes/editar-perfil");
  });
});
