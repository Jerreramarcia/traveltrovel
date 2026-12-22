import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { NewPasswordScreen } from "./NewPasswordScreen";
import { PasswordChangedScreen } from "./PasswordChangedScreen";
import { RecoverScreen } from "./RecoverScreen";
import { clearRecoveryEmail, peekRecoveryEmail, setRecoveryEmail } from "./signupMemory";
import { apiError, installFakeApi, reply } from "./testing";

jest.mock("../../lib/api");
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    useRouter: () => mockRouter,
    Redirect: (props: { href: string }) => <Text>redirect:{props.href}</Text>,
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  clearRecoveryEmail();
});

describe("RecoverScreen", () => {
  it("asks for the code and goes to the new password without revealing whether the account exists", async () => {
    const calls = installFakeApi({ "POST /v1/identidad/recuperar": () => reply(202) });
    await render(<RecoverScreen />);
    await fireEvent.changeText(screen.getByLabelText("Correo"), "Ana@Correo.com");
    await fireEvent.press(screen.getByRole("button", { name: "Enviar código" }));
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith("/nueva-clave");
    });
    expect(calls[0]?.body).toEqual({ email: "ana@correo.com" });
    expect(peekRecoveryEmail()).toBe("ana@correo.com");
  });

  it("rejects an invalid email without calling the API", async () => {
    const calls = installFakeApi({});
    await render(<RecoverScreen />);
    await fireEvent.changeText(screen.getByLabelText("Correo"), "nope");
    await fireEvent.press(screen.getByRole("button", { name: "Enviar código" }));
    expect(await screen.findByText("Escribe un correo válido.")).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("shows the rate limit message on 429", async () => {
    installFakeApi({ "POST /v1/identidad/recuperar": () => apiError(429, "RATE_LIMITED") });
    await render(<RecoverScreen />);
    await fireEvent.changeText(screen.getByLabelText("Correo"), "ana@correo.com");
    await fireEvent.press(screen.getByRole("button", { name: "Enviar código" }));
    expect(await screen.findByText("Demasiados intentos, espera unos minutos")).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

describe("NewPasswordScreen", () => {
  async function fill(code: string, password: string, repeat: string) {
    await fireEvent.changeText(screen.getByLabelText("Código de 6 dígitos"), code);
    await fireEvent.changeText(screen.getByLabelText("Contraseña nueva"), password);
    await fireEvent.changeText(screen.getByLabelText("Repítela"), repeat);
    await fireEvent.press(screen.getByRole("button", { name: "Guardar contraseña" }));
  }

  it("redirects to recover when there is no email in memory", async () => {
    installFakeApi({});
    await render(<NewPasswordScreen />);
    expect(screen.getByText("redirect:/recuperar")).toBeTruthy();
  });

  it("changes the password and moves on to the confirmation", async () => {
    setRecoveryEmail("ana@correo.com");
    const calls = installFakeApi({ "POST /v1/identidad/nueva-clave": () => reply(204) });
    await render(<NewPasswordScreen />);
    await fill("123456", "clave1234", "clave1234");
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith("/clave-cambiada");
    });
    expect(calls[0]?.body).toEqual({
      email: "ana@correo.com",
      code: "123456",
      password: "clave1234",
    });
    expect(peekRecoveryEmail()).toBeNull();
  });

  it("requires both passwords to match", async () => {
    setRecoveryEmail("ana@correo.com");
    const calls = installFakeApi({});
    await render(<NewPasswordScreen />);
    await fill("123456", "clave1234", "otra12345");
    expect(await screen.findByText("Las contraseñas no coinciden.")).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("shows «Código incorrecto» on INVALID_CODE", async () => {
    setRecoveryEmail("ana@correo.com");
    installFakeApi({ "POST /v1/identidad/nueva-clave": () => apiError(400, "INVALID_CODE") });
    await render(<NewPasswordScreen />);
    await fill("123456", "clave1234", "clave1234");
    expect(await screen.findByText("Código incorrecto")).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("shows the rate limit message on 429", async () => {
    setRecoveryEmail("ana@correo.com");
    installFakeApi({ "POST /v1/identidad/nueva-clave": () => apiError(429, "RATE_LIMITED") });
    await render(<NewPasswordScreen />);
    await fill("123456", "clave1234", "clave1234");
    expect(await screen.findByText("Demasiados intentos, espera unos minutos")).toBeTruthy();
  });
});

describe("PasswordChangedScreen", () => {
  it("offers to sign in", async () => {
    await render(<PasswordChangedScreen />);
    expect(screen.getByText("Contraseña cambiada")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Entrar" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/entrar");
  });
});
