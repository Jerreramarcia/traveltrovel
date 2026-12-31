import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { apiError, installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { ConnectedAccountsScreen } from "./ConnectedAccountsScreen";
import { NotificationsScreen } from "./NotificationsScreen";
import { PrivacyScreen } from "./PrivacyScreen";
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
});

describe("NotificationsScreen", () => {
  it("exposes exactly one header", async () => {
    installFakeApi({ "GET /v1/perfil/yo": () => reply(200, profileFixture()) });
    await renderApp(<NotificationsScreen />);
    await screen.findByRole("checkbox", { name: "Resumen semanal" });
    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.getAllByText("Notificaciones")).toHaveLength(2);
  });

  it("sends a deep partial of the notifications only", async () => {
    const calls = installFakeApi({
      "GET /v1/perfil/yo": () => reply(200, profileFixture()),
      "PATCH /v1/perfil/yo": () => reply(200, profileFixture()),
    });
    await renderApp(<NotificationsScreen />);
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Resumen semanal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(calls.find((c) => c.key === "PATCH /v1/perfil/yo")?.body).toEqual({
      preferences: {
        notifications: {
          tripExpenses: true,
          bookings: true,
          salesAndReviews: true,
          newsByEmail: false,
          weeklySummary: true,
        },
      },
    });
  });
});

describe("PrivacyScreen", () => {
  it("shows the hints under the options and keeps the checkbox names", async () => {
    installFakeApi({ "GET /v1/perfil/yo": () => reply(200, profileFixture()) });
    await renderApp(<PrivacyScreen />);
    expect(await screen.findByRole("checkbox", { name: "Perfil público" })).toBeTruthy();
    expect(screen.getByText("Otros ven tu perfil y tus planes")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Descargar mis datos" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Eliminar mi cuenta" })).toBeTruthy();
  });

  it("turning «Perfil público» off refreshes my lists and the creator and public-list pages", async () => {
    const publicOn = profileFixture({
      preferences: {
        ...profileFixture().preferences,
        privacy: { ...profileFixture().preferences.privacy, publicProfile: true },
      },
    });
    installFakeApi({
      "GET /v1/perfil/yo": () => reply(200, publicOn),
      "PATCH /v1/perfil/yo": () => reply(200, profileFixture()),
    });
    const { client } = await renderApp(<PrivacyScreen />);
    const owner = sessionFixture().user.id;
    const lists = ["guardados", owner, "listas"];
    const creator = ["comunidad", owner, "creador", "@juanma"];
    const other = ["planes", owner, "lista", {}];
    for (const key of [lists, creator, other]) client.setQueryData(key, { cached: true });
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Perfil público" }));
    await waitFor(() => {
      expect(client.getQueryState(lists)?.isInvalidated).toBe(true);
    });
    expect(client.getQueryState(creator)?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  });

  it("«Creadores ocultos» opens the list of creators I stopped seeing", async () => {
    installFakeApi({ "GET /v1/perfil/yo": () => reply(200, profileFixture()) });
    await renderApp(<PrivacyScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Creadores ocultos" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/ajustes/creadores-ocultos");
  });

  it("saves a toggle right away with a deep partial of privacy", async () => {
    const calls = installFakeApi({
      "GET /v1/perfil/yo": () => reply(200, profileFixture()),
      "PATCH /v1/perfil/yo": () => reply(200, profileFixture()),
    });
    await renderApp(<PrivacyScreen />);
    await fireEvent.press(
      await screen.findByRole("checkbox", { name: "Que me encuentren por correo" }),
    );
    await waitFor(() => {
      expect(calls.find((c) => c.key === "PATCH /v1/perfil/yo")?.body).toEqual({
        preferences: { privacy: { findableByEmail: true } },
      });
    });
  });
});

describe("ConnectedAccountsScreen", () => {
  it("explains that the last login method cannot be unlinked", async () => {
    installFakeApi({
      "GET /v1/identidad/cuentas": () => reply(200, { methods: ["google"] }),
      "DELETE /v1/identidad/cuentas/google": () => apiError(409, "LAST_LOGIN_METHOD"),
    });
    await renderApp(<ConnectedAccountsScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Desconectar" }));
    expect(
      await screen.findByText(
        "No puedes desconectar Google: es tu único método para entrar. Crea antes una contraseña con «¿Olvidaste tu contraseña?» desde Entrar.",
      ),
    ).toBeTruthy();
  });

  it("unlinks Google when there is another method", async () => {
    let methods = ["password", "google"];
    const calls = installFakeApi({
      "GET /v1/identidad/cuentas": () => reply(200, { methods }),
      "DELETE /v1/identidad/cuentas/google": () => {
        methods = ["password"];
        return reply(204);
      },
    });
    await renderApp(<ConnectedAccountsScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Desconectar" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Desconectar" })).toBeNull();
    });
    expect(calls.some((c) => c.key === "DELETE /v1/identidad/cuentas/google")).toBe(true);
  });
});
