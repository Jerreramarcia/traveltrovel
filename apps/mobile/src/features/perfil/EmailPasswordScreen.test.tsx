import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { changePassword } from "../../lib/api";
import { sessionStore } from "../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { EmailPasswordScreen } from "./EmailPasswordScreen";
import { profileFixture, renderApp } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("expo-router", () => ({ useRouter: () => ({ back: jest.fn() }) }));

beforeEach(() => {
  jest.clearAllMocks();
});

function routes(methods: string[]) {
  return installFakeApi({
    "GET /v1/perfil/yo": () => reply(200, profileFixture()),
    "GET /v1/identidad/cuentas": () => reply(200, { methods }),
  });
}

async function fill() {
  await fireEvent.changeText(await screen.findByLabelText("Contraseña actual"), "actual123");
  await fireEvent.changeText(screen.getByLabelText("Nueva contraseña"), "nueva1234");
  await fireEvent.changeText(screen.getByLabelText("Repite la nueva"), "nueva1234");
  await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));
}

describe("EmailPasswordScreen", () => {
  it("replaces the stored session on success", async () => {
    routes(["password"]);
    const next = sessionFixture({ accessToken: "access-2", refreshToken: "refresh-2" });
    jest.mocked(changePassword).mockImplementation(async () => {
      await sessionStore.save(next);
      return { ok: true, session: next };
    });
    await renderApp(<EmailPasswordScreen />);
    await fill();
    expect(await screen.findByText(/Contraseña cambiada/)).toBeTruthy();
    expect((await sessionStore.load())?.accessToken).toBe("access-2");
  });

  it("shows the wrong-current-password message on INVALID_CREDENTIALS", async () => {
    routes(["password"]);
    jest
      .mocked(changePassword)
      .mockResolvedValue({ ok: false, status: 401, code: "INVALID_CREDENTIALS" });
    await renderApp(<EmailPasswordScreen />);
    await fill();
    expect(await screen.findByText("La contraseña actual no es correcta.")).toBeTruthy();
  });

  it("shows an error, when there is no network", async () => {
    routes(["password"]);
    jest.mocked(changePassword).mockResolvedValue({ ok: false, status: 0 });
    await renderApp(<EmailPasswordScreen />);
    await fill();
    expect(
      await screen.findByText("No hemos podido conectar con el servidor. Inténtalo de nuevo."),
    ).toBeTruthy();
  });

  it("hides the form for Google-only accounts and explains how to create a password", async () => {
    routes(["google"]);
    await renderApp(<EmailPasswordScreen />);
    expect(await screen.findByText(/¿Olvidaste tu contraseña\?/)).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByLabelText("Contraseña actual")).toBeNull();
    });
  });
});
