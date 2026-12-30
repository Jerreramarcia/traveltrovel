import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { OnboardingGate } from "./OnboardingGate";
import { profileFixture, renderApp } from "./testing";
import { GoogleTermsGate } from "../identidad";

import es from "../../locales/es.json";
import { OnboardingScreen } from "./OnboardingScreen";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  Link: (props: { children?: unknown }) => props.children as null,
}));

beforeEach(() => {
  jest.clearAllMocks();
});

const incomplete = () => profileFixture({ onboardingCompleted: false });

function app() {
  return (
    <GoogleTermsGate>
      <OnboardingGate>
        <Text>tabs</Text>
      </OnboardingGate>
    </GoogleTermsGate>
  );
}

describe("OnboardingGate", () => {
  it("«Ahora no» sends PATCH onboardingCompleted: true and the screen does not come back", async () => {
    let profile = incomplete();
    const calls = installFakeApi({
      "GET /v1/perfil/yo": () => reply(200, profile),
      "PATCH /v1/perfil/yo": () => {
        profile = profileFixture({ onboardingCompleted: true });
        return reply(200, profile);
      },
    });
    await renderApp(app());
    await fireEvent.press(await screen.findByRole("button", { name: "Ahora no" }));
    expect(await screen.findByText("tabs")).toBeTruthy();
    expect(calls.find((c) => c.key === "PATCH /v1/perfil/yo")?.body).toEqual({
      onboardingCompleted: true,
    });
    expect(screen.queryByRole("button", { name: "Ahora no" })).toBeNull();
  });

  it("«Ahora no» is disabled while the answers are being saved", async () => {
    let release: () => void = () => {};
    installFakeApi({
      "GET /v1/perfil/yo": () => reply(200, incomplete()),
      "PATCH /v1/perfil/yo": () =>
        new Promise((resolve) => {
          release = () => {
            resolve(reply(200, profileFixture()));
          };
        }),
    });
    await renderApp(app());
    const skip = await screen.findByRole("button", { name: "Ahora no" });
    expect(skip.props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(screen.getByRole("button", { name: "Empezar" }));
    expect(screen.getByRole("button", { name: "Ahora no" }).props.accessibilityState).toMatchObject(
      { disabled: true },
    );
    release();
    expect(await screen.findByText("tabs")).toBeTruthy();
  });

  it("«Empezar» saves the answers together with onboardingCompleted", async () => {
    const calls = installFakeApi({
      "GET /v1/perfil/yo": () => reply(200, incomplete()),
      "PATCH /v1/perfil/yo": () => reply(200, profileFixture()),
    });
    await renderApp(app());
    await fireEvent.changeText(
      await screen.findByLabelText("Ciudad desde la que sueles viajar"),
      "Lisboa",
    );
    await fireEvent.press(screen.getByRole("checkbox", { name: "Gastronomía" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "Encontrar y planificar viajes" }));
    await fireEvent.press(screen.getByRole("button", { name: "Empezar" }));
    expect(await screen.findByText("tabs")).toBeTruthy();
    expect(calls.find((c) => c.key === "PATCH /v1/perfil/yo")?.body).toEqual({
      city: "Lisboa",
      preferences: { interests: ["gastronomia"], intent: ["plan"] },
      onboardingCompleted: true,
    });
  });

  it("does not block the person when the PATCH fails", async () => {
    installFakeApi({
      "GET /v1/perfil/yo": () => reply(200, incomplete()),
      "PATCH /v1/perfil/yo": () => reply(503, { error: { code: "INTERNAL", message: "" } }),
    });
    await renderApp(app());
    await fireEvent.press(await screen.findByRole("button", { name: "Ahora no" }));
    expect(await screen.findByText("tabs")).toBeTruthy();
  });

  it("does not show up when the profile is already completed", async () => {
    installFakeApi({ "GET /v1/perfil/yo": () => reply(200, profileFixture()) });
    await renderApp(app());
    expect(await screen.findByText("tabs")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ahora no" })).toBeNull();
  });

  it("does not show up while the Google terms are pending: terms come first", async () => {
    installFakeApi({ "GET /v1/perfil/yo": () => reply(200, incomplete()) });
    await renderApp(app(), { termsPending: true });
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Ahora no" })).toBeNull();
    });
  });
});

describe("textos de la bienvenida", () => {
  it("«Publicar mis viajes para que otros los usen», sin prometer dinero en ningún texto", async () => {
    installFakeApi({});
    await renderApp(<OnboardingScreen onDone={jest.fn()} />);
    expect(await screen.findByText("Publicar mis viajes para que otros los usen")).toBeTruthy();
    expect(JSON.stringify(es)).not.toMatch(/ganar dinero/i);
  });
});
