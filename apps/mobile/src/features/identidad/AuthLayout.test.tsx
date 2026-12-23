import { render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { AccessGatesProvider } from "./accessGates";
import { AuthLayout } from "./AuthLayout";
import { setPostLoginTarget, takePostLoginTarget } from "./postLoginTarget";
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
  setPostLoginTarget(null);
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

  it("sends a signed-in person to the tabs when no target is saved", async () => {
    setStatus("signedIn");
    await render(<AuthLayout />);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/descubrir");
    // No se pinta el formulario mientras se retira.
    expect(screen.queryByText("auth stack")).toBeNull();
  });

  it("sends a signed-in person to the saved target, only once", async () => {
    setPostLoginTarget("/invitacion/Ab3_dE-fGh1JkLmNoPqRsT");
    setStatus("signedIn");
    const view = await render(<AuthLayout />);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/invitacion/Ab3_dE-fGh1JkLmNoPqRsT");
    // El destino se consume: no queda para el próximo acceso.
    expect(takePostLoginTarget()).toBeNull();
    // Volver a pintar con la misma sesión no navega otra vez (ni a Descubrir).
    await view.rerender(<AuthLayout />);
    expect(mockRouter.dismissTo).toHaveBeenCalledTimes(1);
  });

  it("waits for the root gates (profile, onboarding, terms) before consuming the target", async () => {
    setPostLoginTarget("/invitacion/Ab3_dE-fGh1JkLmNoPqRsT");
    setStatus("signedIn");
    const view = await render(
      <AccessGatesProvider passed={false}>
        <AuthLayout />
      </AccessGatesProvider>,
    );
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    await view.rerender(
      <AccessGatesProvider passed>
        <AuthLayout />
      </AccessGatesProvider>,
    );
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/invitacion/Ab3_dE-fGh1JkLmNoPqRsT");
  });
});
