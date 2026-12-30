import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { revokeSession } from "../../lib/api";
import { lastSignOutReason, sessionStore } from "../../lib/session";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { DeleteAccountScreen } from "./DeleteAccountScreen";
import { renderApp } from "./testing";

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
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(() => {
  jest.clearAllMocks();
});

const deleteButton = () => screen.getByRole("button", { name: "Eliminar mi cuenta" });
const isDisabled = (el: unknown) =>
  (el as { props: { accessibilityState: { disabled: boolean } } }).props.accessibilityState
    .disabled;

async function fillConfirmation(text: string, acknowledge = true) {
  if (acknowledge) {
    await fireEvent.press(
      screen.getByRole("checkbox", { name: "Entiendo que no se puede deshacer." }),
    );
  }
  await fireEvent.changeText(screen.getByLabelText("Escribe ELIMINAR para confirmar"), text);
}

describe("DeleteAccountScreen", () => {
  it("keeps the button disabled with «eliminar» in lowercase", async () => {
    installFakeApi({});
    await renderApp(<DeleteAccountScreen />);
    await fillConfirmation("eliminar");
    expect(isDisabled(deleteButton())).toBe(true);
    expect(screen.getByText("Marca la casilla y escribe ELIMINAR")).toBeTruthy();
  });

  it("keeps the button disabled when the checkbox is not ticked", async () => {
    installFakeApi({});
    await renderApp(<DeleteAccountScreen />);
    await fillConfirmation("ELIMINAR", false);
    expect(isDisabled(deleteButton())).toBe(true);
  });

  it("deletes, wipes the session storage without calling salir, and shows the goodbye", async () => {
    const calls = installFakeApi({ "DELETE /v1/perfil/yo": () => reply(204) });
    await renderApp(<DeleteAccountScreen />);
    await fillConfirmation("ELIMINAR");
    expect(isDisabled(deleteButton())).toBe(false);
    await fireEvent.press(deleteButton());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith("/ajustes/cuenta-eliminada");
    });
    await waitFor(async () => {
      expect(await sessionStore.load()).toBeNull();
    });
    // La cuenta ya no existe: se borra lo guardado en el móvil, como al cerrar sesión.
    expect(lastSignOutReason()).toBe("signOut");
    expect(calls.find((c) => c.key === "DELETE /v1/perfil/yo")?.body).toEqual({
      confirmation: "ELIMINAR",
    });
    expect(mockRouter.dismissAll).toHaveBeenCalled();
    expect(revokeSession).not.toHaveBeenCalled();
    expect(calls.some((c) => c.key === "POST /v1/identidad/salir")).toBe(false);
  });

  it("keeps the session and shows an error when the API fails", async () => {
    installFakeApi({ "DELETE /v1/perfil/yo": () => apiError(503, "AUTH_PROVIDER_UNAVAILABLE") });
    await renderApp(<DeleteAccountScreen />);
    await fillConfirmation("ELIMINAR");
    await fireEvent.press(deleteButton());
    expect(
      await screen.findByText("No hemos podido conectar con el servidor. Inténtalo de nuevo."),
    ).toBeTruthy();
    expect(await sessionStore.load()).not.toBeNull();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("keeps the button disabled until the box is checked, even with ELIMINAR typed", async () => {
    await renderApp(<DeleteAccountScreen />);
    await fillConfirmation("ELIMINAR", false);
    expect(isDisabled(deleteButton())).toBe(true);
  });

  it("«Cancelar» vuelve atrás sin borrar nada", async () => {
    await renderApp(<DeleteAccountScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
