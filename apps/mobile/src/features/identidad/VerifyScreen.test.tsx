import { LEGAL_DOCUMENT_KEYS } from "@app/contracts/schemas";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { VerifyScreen } from "./VerifyScreen";
import { clearPendingSignup, peekPendingSignup, setPendingSignup } from "./signupMemory";
import { apiError, installFakeApi, reply, sessionFixture } from "./testing";
import { useSession } from "./useSession";

jest.mock("../../lib/api");
jest.mock("./useSession");
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  Redirect: (props: { href: string }) => {
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    return <Text>redirect:{props.href}</Text>;
  },
}));

const signIn = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  signIn.mockResolvedValue(undefined);
  jest.mocked(useSession).mockReturnValue({
    status: "signedOut",
    session: null,
    signIn,
    signOut: jest.fn(),
  });
  setPendingSignup({
    email: "ana@correo.com",
    acceptedDocuments: [...LEGAL_DOCUMENT_KEYS],
    newsByEmail: true,
  });
});

afterEach(() => {
  jest.useRealTimers();
  clearPendingSignup();
});

async function typeCodeAndSubmit(code = "123456") {
  await fireEvent.changeText(screen.getByLabelText("Código de 6 dígitos"), code);
  await fireEvent.press(screen.getByRole("button", { name: "Verificar" }));
}

describe("VerifyScreen", () => {
  it("shows the email, the 5 minute expiry and goes back to sign up without email", async () => {
    installFakeApi({});
    await render(<VerifyScreen />);
    expect(screen.getByText(/ana@correo\.com/)).toBeTruthy();
    expect(screen.getByText(/Caduca en 5 minutos/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cambiar correo" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/crear-cuenta");
  });

  it("redirects to sign up when there is no signup in memory", async () => {
    clearPendingSignup();
    installFakeApi({});
    await render(<VerifyScreen />);
    expect(screen.getByText("redirect:/crear-cuenta")).toBeTruthy();
  });

  it("shows «Código incorrecto» on INVALID_CODE", async () => {
    installFakeApi({ "POST /v1/identidad/verificar": () => apiError(400, "INVALID_CODE") });
    await render(<VerifyScreen />);
    await typeCodeAndSubmit();
    expect(await screen.findByText("Código incorrecto")).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("shows the expired message on EXPIRED_CODE", async () => {
    installFakeApi({ "POST /v1/identidad/verificar": () => apiError(400, "EXPIRED_CODE") });
    await render(<VerifyScreen />);
    await typeCodeAndSubmit();
    expect(await screen.findByText("El código ha caducado. Pide uno nuevo.")).toBeTruthy();
  });

  it("shows the rate limit message on 429", async () => {
    installFakeApi({ "POST /v1/identidad/verificar": () => apiError(429, "RATE_LIMITED") });
    await render(<VerifyScreen />);
    await typeCodeAndSubmit();
    expect(await screen.findByText("Demasiados intentos, espera unos minutos")).toBeTruthy();
  });

  it("does not call the API with an incomplete code", async () => {
    const calls = installFakeApi({});
    await render(<VerifyScreen />);
    await typeCodeAndSubmit("123");
    expect(await screen.findByText("Escribe los 6 dígitos.")).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("keeps resend disabled for the first 30 s and enables it afterwards", async () => {
    const calls = installFakeApi({ "POST /v1/identidad/reenviar-codigo": () => reply(202) });
    await render(<VerifyScreen />);
    const resend = () => screen.getByRole("button", { name: /Reenviar código/ });
    expect(
      (resend().props as { accessibilityState: { disabled: boolean } }).accessibilityState.disabled,
    ).toBe(true);
    expect(screen.getByText("Podrás pedir otro código en 30 s.")).toBeTruthy();
    await fireEvent.press(resend());
    expect(calls).toHaveLength(0);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(29_000);
    });
    expect(screen.getByText("Podrás pedir otro código en 1 s.")).toBeTruthy();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(
      (resend().props as { accessibilityState: { disabled: boolean } }).accessibilityState.disabled,
    ).toBe(false);

    await fireEvent.press(resend());
    await waitFor(() => {
      expect(calls).toEqual([
        expect.objectContaining({
          key: "POST /v1/identidad/reenviar-codigo",
          body: { email: "ana@correo.com" },
        }),
      ]);
    });
    // Tras reenviar vuelve la cuenta atrás.
    expect(await screen.findByText("Podrás pedir otro código en 30 s.")).toBeTruthy();
  });

  it("signs in, then records the acceptances and the news preference without blocking", async () => {
    const session = sessionFixture();
    const calls = installFakeApi({
      "POST /v1/identidad/verificar": () => reply(200, session),
      "POST /v1/legal/aceptar": () => reply(204),
      "PATCH /v1/perfil/yo": () => reply(200, {}),
    });
    await render(<VerifyScreen />);
    await typeCodeAndSubmit();

    await waitFor(() => {
      expect(signIn).toHaveBeenCalledWith(session);
    });
    await waitFor(() => {
      expect(calls.map((c) => c.key)).toEqual([
        "POST /v1/identidad/verificar",
        "POST /v1/legal/aceptar",
        "PATCH /v1/perfil/yo",
      ]);
    });
    expect(calls[0]?.body).toEqual({ email: "ana@correo.com", code: "123456" });
    expect(calls[1]).toMatchObject({
      body: { documents: [...LEGAL_DOCUMENT_KEYS] },
      auth: "Bearer access-1",
    });
    expect(calls[2]).toMatchObject({
      body: { preferences: { notifications: { newsByEmail: true } } },
      auth: "Bearer access-1",
    });
    expect(peekPendingSignup()).toBeNull();
  });

  it("does not patch preferences when the news checkbox was off, and ignores follow-up failures", async () => {
    setPendingSignup({
      email: "ana@correo.com",
      acceptedDocuments: [...LEGAL_DOCUMENT_KEYS],
      newsByEmail: false,
    });
    const calls = installFakeApi({
      "POST /v1/identidad/verificar": () => reply(200, sessionFixture()),
      "POST /v1/legal/aceptar": () => apiError(503, "AUTH_PROVIDER_UNAVAILABLE"),
    });
    await render(<VerifyScreen />);
    await typeCodeAndSubmit();
    await waitFor(() => {
      expect(calls.map((c) => c.key)).toContain("POST /v1/legal/aceptar");
    });
    expect(calls.map((c) => c.key)).not.toContain("PATCH /v1/perfil/yo");
    expect(screen.queryByText(/Algo ha ido mal/)).toBeNull();
    expect(signIn).toHaveBeenCalledTimes(1);
  });
});
