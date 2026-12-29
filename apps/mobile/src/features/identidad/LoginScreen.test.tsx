import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { LoginScreen } from "./LoginScreen";
import { setPostLoginTarget } from "./postLoginTarget";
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
  Link: (props: { children?: unknown }) => props.children as null,
}));
const mockOpenAuthSession = jest.fn();
jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: (...args: unknown[]) => mockOpenAuthSession(...args) as unknown,
}));
jest.mock("expo-linking", () => ({
  createURL: (path: string) => `traveltrovel://${path}`,
  parse: (url: string) => {
    const query = new URL(url.replace("traveltrovel://", "https://x/")).searchParams;
    return { queryParams: Object.fromEntries(query.entries()) };
  },
}));

const signIn = jest.fn();
const signOut = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  signIn.mockResolvedValue(undefined);
  jest.mocked(useSession).mockReturnValue({ status: "signedOut", session: null, signIn, signOut });
});

async function submitCredentials(email = "ana@correo.com", password = "clave1234") {
  await fireEvent.changeText(screen.getByLabelText("Correo"), email);
  await fireEvent.changeText(screen.getByLabelText("Contraseña"), password);
  await fireEvent.press(screen.getByRole("button", { name: "Entrar" }));
}

describe("LoginScreen", () => {
  it("offers recovery, Apple as «Muy pronto» and exploring without an account", async () => {
    installFakeApi({});
    await render(<LoginScreen />);
    expect(screen.getByText("Muy pronto")).toBeTruthy();
    const apple = screen.getByRole("button", { name: /Apple/ });
    expect(
      (apple.props as { accessibilityState: { disabled: boolean } }).accessibilityState.disabled,
    ).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "¿Olvidaste tu contraseña?" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/recuperar");
    await fireEvent.press(screen.getByRole("button", { name: "Explorar planes sin cuenta" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/descubrir");
  });

  it("«Explorar planes sin cuenta» vuelve al destino guardado (la invitación) si lo hay", async () => {
    installFakeApi({});
    setPostLoginTarget("/invitacion/Ab3_dE-fGh1JkLmNoPqRsT");
    await render(<LoginScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Explorar planes sin cuenta" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/invitacion/Ab3_dE-fGh1JkLmNoPqRsT");
  });

  it("signs in with the session the API returns", async () => {
    const session = sessionFixture();
    const calls = installFakeApi({ "POST /v1/identidad/entrar": () => reply(200, session) });
    await render(<LoginScreen />);
    await submitCredentials("Ana@Correo.com");
    await waitFor(() => {
      expect(signIn).toHaveBeenCalledWith(session);
    });
    expect(calls[0]?.body).toEqual({ email: "ana@correo.com", password: "clave1234" });
  });

  it("shows the credentials error on INVALID_CREDENTIALS", async () => {
    installFakeApi({ "POST /v1/identidad/entrar": () => apiError(401, "INVALID_CREDENTIALS") });
    await render(<LoginScreen />);
    await submitCredentials();
    expect(await screen.findByText("Correo o contraseña incorrectos")).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("shows the rate limit message on 429", async () => {
    installFakeApi({ "POST /v1/identidad/entrar": () => apiError(429, "RATE_LIMITED") });
    await render(<LoginScreen />);
    await submitCredentials();
    expect(await screen.findByText("Demasiados intentos, espera unos minutos")).toBeTruthy();
  });

  it("does not call the API with an invalid email", async () => {
    const calls = installFakeApi({});
    await render(<LoginScreen />);
    await submitCredentials("no-es-un-correo");
    expect(await screen.findByText("Escribe un correo válido.")).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("explains a GOOGLE_EMAIL_CONFLICT: sign in with email and password", async () => {
    installFakeApi({
      "GET /v1/identidad/google/iniciar": () =>
        reply(200, { url: "https://accounts.example/auth", challenge: "challenge-1" }),
      "POST /v1/identidad/google/canjear": () => apiError(409, "GOOGLE_EMAIL_CONFLICT"),
    });
    mockOpenAuthSession.mockResolvedValue({
      type: "success",
      url: "traveltrovel://auth/google?neon_auth_session_verifier=verifier-1",
    });
    await render(<LoginScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Google" }));
    expect(
      await screen.findByText(
        "Ya existe una cuenta con este correo. Entra con tu correo y contraseña.",
      ),
    ).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
  });
});
