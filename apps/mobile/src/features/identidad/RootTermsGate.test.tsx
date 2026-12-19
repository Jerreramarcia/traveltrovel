import { render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import "../../lib/i18n";
import { sessionStore, termsMarker } from "../../lib/session";
import { GoogleTermsGate } from "./RootTermsGate";
import { hydrateGoogleTerms, isGoogleTermsPending } from "./googleTermsGate";
import { SessionProvider } from "./SessionProvider";
import { sessionFixture } from "./testing";

jest.mock("../../lib/api", () => ({
  revokeSession: jest.fn(() => Promise.resolve()),
  apiBaseUrl: () => "http://api.test",
}));
jest.mock("expo-secure-store", () =>
  jest.requireActual<typeof import("./secureStoreMock")>("./secureStoreMock").secureStoreMock(),
);
jest.mock("expo-router", () => ({
  Link: (props: { children?: unknown }) => props.children as null,
}));

beforeEach(async () => {
  await sessionStore.clear();
  hydrateGoogleTerms(false);
});

async function renderGate() {
  await render(
    <SessionProvider>
      <GoogleTermsGate>
        <Text>tabs</Text>
      </GoogleTermsGate>
    </SessionProvider>,
  );
}

describe("GoogleTermsGate", () => {
  it("shows the terms and not the tabs at startup when a session and the marker are stored", async () => {
    await sessionStore.save(sessionFixture({ isNewUser: true }));
    await termsMarker.set();
    await renderGate();
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeTruthy();
    expect(screen.queryByText("tabs")).toBeNull();
  });

  it("shows the tabs when signed in without the marker", async () => {
    await sessionStore.save(sessionFixture());
    await renderGate();
    expect(await screen.findByText("tabs")).toBeTruthy();
  });

  it("ignores a stray marker without a session", async () => {
    await termsMarker.set();
    await renderGate();
    expect(await screen.findByText("tabs")).toBeTruthy();
    expect(isGoogleTermsPending()).toBe(false);
  });

  it("drops the gate when the session is wiped", async () => {
    await sessionStore.save(sessionFixture({ isNewUser: true }));
    await termsMarker.set();
    await renderGate();
    await screen.findByRole("button", { name: "Continuar" });
    await sessionStore.clear();
    await waitFor(() => {
      expect(screen.getByText("tabs")).toBeTruthy();
    });
    expect(await termsMarker.load()).toBe(false);
  });
});
