import * as SecureStore from "expo-secure-store";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { i18n } from "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { LanguageScreen } from "./LanguageScreen";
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

afterEach(async () => {
  await i18n.changeLanguage("es");
});

describe("language", () => {
  it("shows untranslated texts in Spanish, not as keys, when the language is English", async () => {
    await i18n.changeLanguage("en");
    expect(i18n.t("settings.signOut")).toBe("Cerrar sesión");
    expect(i18n.t("tabs.profile")).not.toBe("tabs.profile");
    await i18n.changeLanguage("pt");
    expect(i18n.t("settings.signOut")).toBe("Cerrar sesión");
  });

  it("saves the language: PATCH, local switch and persisted choice", async () => {
    const calls = installFakeApi({
      "GET /v1/perfil/yo": () => reply(200, profileFixture()),
      "PATCH /v1/perfil/yo": () => reply(200, profileFixture({ language: "en" })),
    });
    await renderApp(<LanguageScreen />);
    await fireEvent.press(await screen.findByRole("radio", { name: "English" }));
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => {
      expect(i18n.language).toBe("en");
    });
    expect(calls.find((c) => c.key === "PATCH /v1/perfil/yo")?.body).toEqual({ language: "en" });
    expect(mockRouter.back).toHaveBeenCalled();
    expect(await SecureStore.getItemAsync("language.v1")).toBe("en");
  });
});
