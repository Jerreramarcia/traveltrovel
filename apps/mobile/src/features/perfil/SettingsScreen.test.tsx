import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { revokeSession } from "../../lib/api";
import { sessionStore } from "../../lib/session";
import { installFakeApi, reply } from "../../lib/testing";
import { SettingsScreen } from "./SettingsScreen";
import { profileFixture, renderApp } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(revokeSession).mockResolvedValue(undefined);
  installFakeApi({ "GET /v1/perfil/yo": () => reply(200, profileFixture()) });
});

describe("SettingsScreen", () => {
  it("lists the account, preferences, privacy and legal sections, without billing or help centre", async () => {
    await renderApp(<SettingsScreen />);
    for (const name of [
      "Editar perfil",
      "Correo y contraseña",
      "Cuentas conectadas",
      "Idioma",
      "Moneda",
      "Notificaciones",
      "Privacidad y datos",
      "Términos y privacidad",
      "Cerrar sesión",
    ]) {
      expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toBeTruthy();
    }
    expect(screen.queryByText(/Cobros y datos fiscales/)).toBeNull();
    expect(screen.queryByText(/Centro de ayuda/)).toBeNull();
  });

  it("navigates to the sub-screens", async () => {
    await renderApp(<SettingsScreen />);
    await fireEvent.press(screen.getByRole("button", { name: /^Idioma/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/ajustes/idioma");
  });

  it("has the back circle in the top row and goes back", async () => {
    await renderApp(<SettingsScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("signs out: clears the stored session and revokes it", async () => {
    await renderApp(<SettingsScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(async () => {
      expect(await sessionStore.load()).toBeNull();
    });
    expect(revokeSession).toHaveBeenCalledTimes(1);
  });

  it("with unsent expense changes, warns before signing out and only signs out on confirm", async () => {
    await renderApp(<SettingsScreen unsentChanges={2} />);
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(
      screen.getByText(
        "Tienes 2 cambios de gastos sin enviar. Si cierras sesión ahora, se perderán.",
      ),
    ).toBeTruthy();
    expect(await sessionStore.load()).not.toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText(/sin enviar/)).toBeNull();
    expect(await sessionStore.load()).not.toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión" }));
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión igualmente" }));
    await waitFor(async () => {
      expect(await sessionStore.load()).toBeNull();
    });
  });
});

describe("SettingsScreen · subidas sin terminar", () => {
  it.each([
    [1, "Tienes 1 subida sin terminar; si cierras sesión se perderá."],
    [3, "Tienes 3 subidas sin terminar; si cierras sesión se perderán."],
  ])("con %i, avisa antes de cerrar sesión", async (count, text) => {
    await renderApp(<SettingsScreen unsentUploads={count} />);
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(screen.getByText(text)).toBeTruthy();
  });
});
