import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../src/lib/i18n";
import { useSession } from "../../src/features/identidad";
import Perfil from "./perfil";

jest.mock("../../src/features/identidad", () => ({ useSession: jest.fn() }));
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("../../src/features/perfil", () => ({
  MyProfileScreen: ({ onReview }: { onReview?: () => void }) => {
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    return (
      <>
        <Text>mi perfil</Text>
        {onReview === undefined ? null : <Text onPress={onReview}>revisar</Text>}
      </>
    );
  },
}));
const mockReviewer = jest.fn(() => false);
jest.mock("../../src/features/planes", () => ({ useIsReviewer: () => mockReviewer() }));
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

const setStatus = (status: "loading" | "signedOut" | "signedIn") =>
  jest.mocked(useSession).mockReturnValue({
    status,
    session: null,
    signIn: jest.fn(),
    signOut: jest.fn(),
  });

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Perfil tab", () => {
  it("offers «Entrar o crear cuenta» without a session", async () => {
    setStatus("signedOut");
    await render(<Perfil />);
    await fireEvent.press(screen.getByRole("button", { name: "Entrar o crear cuenta" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/entrar");
    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.getByRole("header", { name: "Perfil" })).toBeTruthy();
  });

  it("shows my profile and no sign-in offer with a session", async () => {
    setStatus("signedIn");
    await render(<Perfil />);
    expect(screen.queryByRole("button", { name: "Entrar o crear cuenta" })).toBeNull();
    expect(screen.getByText("mi perfil")).toBeTruthy();
    expect(screen.queryByText("revisar")).toBeNull();
  });

  it("da «Revisar planes» solo a las cuentas revisoras", async () => {
    setStatus("signedIn");
    mockReviewer.mockReturnValue(true);
    await render(<Perfil />);
    await fireEvent.press(screen.getByText("revisar"));
    expect(mockRouter.push).toHaveBeenCalledWith("/revision");
  });
});
