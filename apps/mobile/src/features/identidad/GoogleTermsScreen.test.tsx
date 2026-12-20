import { LEGAL_DOCUMENT_KEYS } from "@app/contracts/schemas";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { GoogleTermsScreen } from "./GoogleTermsScreen";
import { beginGoogleTerms, isGoogleTermsPending, resolveGoogleTerms } from "./googleTermsGate";
import { apiError, installFakeApi, reply } from "./testing";
import { termsMarker } from "../../lib/session";
import { useSession } from "./useSession";

jest.mock("../../lib/api");
jest.mock("./useSession");
jest.mock("expo-secure-store", () =>
  jest.requireActual<typeof import("./secureStoreMock")>("./secureStoreMock").secureStoreMock(),
);

jest.mock("expo-router", () => ({
  Link: (props: { children?: unknown }) => props.children as null,
}));

const signOut = jest.fn();

beforeEach(async () => {
  jest.clearAllMocks();
  signOut.mockResolvedValue(undefined);
  await beginGoogleTerms();
  jest.mocked(useSession).mockReturnValue({
    status: "signedIn",
    session: null,
    signIn: jest.fn(),
    signOut,
  });
});

afterEach(async () => {
  await resolveGoogleTerms();
});

async function tickBoth() {
  await fireEvent.press(screen.getByRole("checkbox", { name: /18 años/ }));
  await fireEvent.press(screen.getByRole("checkbox", { name: /Acepto los Términos/ }));
}

describe("GoogleTermsScreen", () => {
  it("does not record anything until both boxes are ticked", async () => {
    const calls = installFakeApi({});
    await render(<GoogleTermsScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText("Confirma que tienes 18 años o más.")).toBeTruthy();
    expect(calls).toHaveLength(0);
    expect(isGoogleTermsPending()).toBe(true);
  });

  it("records every legal document and releases the gate", async () => {
    const calls = installFakeApi({ "POST /v1/legal/aceptar": () => reply(204) });
    await render(<GoogleTermsScreen />);
    await tickBoth();
    await fireEvent.press(screen.getByRole("button", { name: "Continuar" }));
    await waitFor(() => {
      expect(isGoogleTermsPending()).toBe(false);
    });
    expect(calls).toEqual([
      expect.objectContaining({
        key: "POST /v1/legal/aceptar",
        body: { documents: [...LEGAL_DOCUMENT_KEYS] },
      }),
    ]);
    expect(signOut).not.toHaveBeenCalled();
    expect(await termsMarker.load()).toBe(false);
  });

  it("keeps the gate closed and shows an error when recording fails", async () => {
    installFakeApi({ "POST /v1/legal/aceptar": () => apiError(503, "AUTH_PROVIDER_UNAVAILABLE") });
    await render(<GoogleTermsScreen />);
    await tickBoth();
    await fireEvent.press(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/No hemos podido conectar/)).toBeTruthy();
    expect(isGoogleTermsPending()).toBe(true);
    expect(await termsMarker.load()).toBe(true);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("signs out when the person cancels, so no session is left without acceptances", async () => {
    const calls = installFakeApi({});
    let pendingWhenSigningOut: boolean | undefined;
    signOut.mockImplementation(() => {
      pendingWhenSigningOut = isGoogleTermsPending();
      return Promise.resolve();
    });
    await render(<GoogleTermsScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => {
      expect(signOut).toHaveBeenCalledTimes(1);
    });
    // La sesión se cierra con la puerta aún cerrada: no se pasa por las pestañas.
    expect(pendingWhenSigningOut).toBe(true);
    await waitFor(() => {
      expect(isGoogleTermsPending()).toBe(false);
    });
    expect(await termsMarker.load()).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
