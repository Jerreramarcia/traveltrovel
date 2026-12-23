import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { PasteLinkJoinScreen } from "./PasteLinkJoinScreen";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("../../lib/clipboard", () => ({
  getStringAsync: jest.fn(() =>
    Promise.resolve("Únete: http://localhost:8788/i/Ab3_dE-fGh1JkLmNoPqRsT 👋"),
  ),
}));

const TOKEN = "Ab3_dE-fGh1JkLmNoPqRsT";

beforeEach(() => {
  jest.clearAllMocks();
});

describe("PasteLinkJoinScreen", () => {
  it("opens the invitation of a pasted text with a link", async () => {
    await render(<PasteLinkJoinScreen />);
    await fireEvent.changeText(
      screen.getByLabelText("Enlace de la invitación"),
      `Únete: https://app-web-staging.jerreramarcia.workers.dev/i/${TOKEN} 👋`,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Continuar" }));
    expect(mockRouter.replace).toHaveBeenCalledWith(`/invitacion/${TOKEN}`);
    expect(screen.queryByText("Ese enlace no es una invitación")).toBeNull();
  });

  it("says so when the text has no invitation token", async () => {
    await render(<PasteLinkJoinScreen />);
    await fireEvent.changeText(screen.getByLabelText("Enlace de la invitación"), "hola");
    await fireEvent.press(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Ese enlace no es una invitación")).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("pastes from the clipboard only when asked", async () => {
    await render(<PasteLinkJoinScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Pegar del portapapeles" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continuar" }));
    expect(mockRouter.replace).toHaveBeenCalledWith(`/invitacion/${TOKEN}`);
  });
});
