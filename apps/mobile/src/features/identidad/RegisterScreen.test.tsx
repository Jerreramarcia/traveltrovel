import { LEGAL_DOCUMENT_KEYS } from "@app/contracts/schemas";
import { Text } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { RegisterScreen } from "./RegisterScreen";
import { peekPendingSignup, clearPendingSignup } from "./signupMemory";
import { apiError, installFakeApi, reply } from "./testing";
import { useSession } from "./useSession";

jest.mock("../../lib/api");
jest.mock("./useSession");
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  Link: (props: { children?: unknown }) => props.children as null,
}));
jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  clearPendingSignup();
  jest.mocked(useSession).mockReturnValue({
    status: "signedOut",
    session: null,
    signIn: jest.fn(),
    signOut: jest.fn(),
  });
});

async function fill(password: string) {
  await fireEvent.changeText(screen.getByLabelText("Nombre"), "Ana Pérez");
  await fireEvent.changeText(screen.getByLabelText("Correo"), "Ana@Correo.com");
  await fireEvent.changeText(screen.getByLabelText("Contraseña"), password);
}

describe("RegisterScreen", () => {
  it("shows the notice it receives above the form (the invitation one)", async () => {
    installFakeApi({});
    await render(<RegisterScreen notice={<Text>Te unirás a Kioto</Text>} />);
    expect(screen.getByText("Te unirás a Kioto")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Crear cuenta" })).toBeTruthy();
  });

  it("shows the password error and never calls the API with a weak password", async () => {
    const calls = installFakeApi({});
    await render(<RegisterScreen />);
    await fill("corta1");
    await fireEvent.press(screen.getByRole("checkbox", { name: /18 años/ }));
    await fireEvent.press(screen.getByRole("checkbox", { name: /Acepto los Términos/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear cuenta" }));
    expect(
      await screen.findByText(
        "La contraseña debe tener de 8 a 128 caracteres, con letras y números.",
      ),
    ).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("does not submit without the 18+ checkbox", async () => {
    const calls = installFakeApi({});
    await render(<RegisterScreen />);
    await fill("clave1234");
    await fireEvent.press(screen.getByRole("checkbox", { name: /Acepto los Términos/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear cuenta" }));
    expect(await screen.findByText("Confirma que tienes 18 años o más.")).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("does not submit without accepting the terms", async () => {
    const calls = installFakeApi({});
    await render(<RegisterScreen />);
    await fill("clave1234");
    await fireEvent.press(screen.getByRole("checkbox", { name: /18 años/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear cuenta" }));
    expect(
      await screen.findByText("Acepta los términos y la política de privacidad."),
    ).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("registers with every legal key, keeps them in memory and goes to verify", async () => {
    const calls = installFakeApi({ "POST /v1/identidad/registro": () => reply(202) });
    await render(<RegisterScreen />);
    await fill("clave1234");
    await fireEvent.press(screen.getByRole("checkbox", { name: /18 años/ }));
    await fireEvent.press(screen.getByRole("checkbox", { name: /Acepto los Términos/ }));
    await fireEvent.press(screen.getByRole("checkbox", { name: /novedades/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear cuenta" }));

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith("/verificar");
    });
    expect(calls).toEqual([
      expect.objectContaining({
        key: "POST /v1/identidad/registro",
        body: {
          name: "Ana Pérez",
          email: "ana@correo.com",
          password: "clave1234",
          acceptedDocuments: [...LEGAL_DOCUMENT_KEYS],
        },
      }),
    ]);
    expect(peekPendingSignup()).toEqual({
      email: "ana@correo.com",
      acceptedDocuments: [...LEGAL_DOCUMENT_KEYS],
      newsByEmail: true,
    });
  });

  it("shows the rate limit message on 429 and stays on the screen", async () => {
    installFakeApi({ "POST /v1/identidad/registro": () => apiError(429, "RATE_LIMITED") });
    await render(<RegisterScreen />);
    await fill("clave1234");
    await fireEvent.press(screen.getByRole("checkbox", { name: /18 años/ }));
    await fireEvent.press(screen.getByRole("checkbox", { name: /Acepto los Términos/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear cuenta" }));
    expect(await screen.findByText("Demasiados intentos, espera unos minutos")).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(peekPendingSignup()).toBeNull();
  });
});
