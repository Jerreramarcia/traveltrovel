import { render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { AuthLayout } from "./AuthLayout";
import { useSession, type SessionState } from "./useSession";

const mockRouter = { dismissTo: jest.fn() };
jest.mock("../../lib/api");
jest.mock("./useSession");
jest.mock("expo-router", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Link: (props: { children?: unknown }) => props.children as null,
    Stack: () => <Text>auth stack</Text>,
    useRouter: () => mockRouter,
  };
});

const setStatus = (status: SessionState["status"]) =>
  jest.mocked(useSession).mockReturnValue({
    status,
    session: null,
    signIn: jest.fn(),
    signOut: jest.fn(),
  });

beforeEach(() => {
  mockRouter.dismissTo.mockClear();
});

describe("AuthLayout", () => {
  it("renders nothing while the stored session is loading", async () => {
    setStatus("loading");
    await render(<AuthLayout />);
    expect(screen.queryByText("auth stack")).toBeNull();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it("shows the auth screens when signed out", async () => {
    setStatus("signedOut");
    await render(<AuthLayout />);
    expect(screen.getByText("auth stack")).toBeTruthy();
  });

  it("sends a signed-in person to the tabs", async () => {
    setStatus("signedIn");
    await render(<AuthLayout />);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/descubrir");
    // No se pinta el formulario mientras se retira.
    expect(screen.queryByText("auth stack")).toBeNull();
  });
});
