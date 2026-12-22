import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { EditProfileScreen } from "./EditProfileScreen";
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

async function openForm(routes: Record<string, () => Response> = {}) {
  const calls = installFakeApi({
    "GET /v1/perfil/yo": () => reply(200, profileFixture()),
    ...routes,
  });
  await renderApp(<EditProfileScreen />);
  await screen.findByDisplayValue("juanma");
  return calls;
}

describe("EditProfileScreen", () => {
  it("shows «Ese usuario ya existe» on USERNAME_TAKEN", async () => {
    await openForm({ "PATCH /v1/perfil/yo": () => apiError(409, "USERNAME_TAKEN") });
    await fireEvent.changeText(screen.getByLabelText("Usuario"), "ana");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText("Ese usuario ya existe")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("sends only what changed, normalises the username and goes back", async () => {
    const calls = await openForm({
      "PATCH /v1/perfil/yo": () => reply(200, profileFixture({ username: "ana", city: null })),
    });
    await fireEvent.changeText(screen.getByLabelText("Usuario"), " Ana ");
    await fireEvent.changeText(screen.getByLabelText("Ciudad"), "");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(calls.find((c) => c.key === "PATCH /v1/perfil/yo")?.body).toEqual({
      username: "ana",
      city: null,
    });
  });

  it("rejects an invalid username without calling the API", async () => {
    const calls = await openForm();
    await fireEvent.changeText(screen.getByLabelText("Usuario"), "ju");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText(/De 3 a 30 caracteres/)).toBeTruthy();
    expect(calls.some((c) => c.key === "PATCH /v1/perfil/yo")).toBe(false);
  });
});
