import { render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { AuthLayout } from "./AuthLayout";
import { beginGoogleTerms, resolveGoogleTerms } from "./googleTermsGate";
import { useSession, type SessionState } from "./useSession";

jest.mock("../../lib/api");
jest.mock("./useSession");
jest.mock("expo-router", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Link: (props: { children?: unknown }) => props.children as null,
    Redirect: (props: { href: string }) => <Text>redirect:{props.href}</Text>,
    Stack: () => <Text>auth stack</Text>,
  };
});

const setStatus = (status: SessionState["status"]) =>
  jest.mocked(useSession).mockReturnValue({
    status,
    session: null,
    signIn: jest.fn(),
    signOut: jest.fn(),
  });

afterEach(() => {
  resolveGoogleTerms();
});

describe("AuthLayout", () => {
  it("renders nothing while the stored session is loading", async () => {
    setStatus("loading");
    await render(<AuthLayout />);
    expect(screen.queryByText(/auth stack|redirect/)).toBeNull();
  });

  it("shows the auth screens when signed out", async () => {
    setStatus("signedOut");
    await render(<AuthLayout />);
    expect(screen.getByText("auth stack")).toBeTruthy();
  });

  it("sends a signed-in person to the tabs", async () => {
    setStatus("signedIn");
    await render(<AuthLayout />);
    expect(screen.getByText("redirect:/descubrir")).toBeTruthy();
  });

  it("holds a signed-in new Google user on the terms until they decide", async () => {
    setStatus("signedIn");
    beginGoogleTerms();
    await render(<AuthLayout />);
    expect(screen.queryByText(/redirect/)).toBeNull();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeTruthy();
  });
});
