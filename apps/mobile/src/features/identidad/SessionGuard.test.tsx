import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { SessionGuard } from "./SessionGuard";
import { useSession } from "./useSession";

jest.mock("./useSession");
jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => {
    const { Text: T } = jest.requireActual<typeof import("react-native")>("react-native");
    return <T>redirect:{href}</T>;
  },
}));

const status = (s: "loading" | "signedOut" | "signedIn") =>
  jest.mocked(useSession).mockReturnValue({
    status: s,
    session: null,
    signIn: jest.fn(),
    signOut: jest.fn(),
  });

describe("SessionGuard", () => {
  it("renders children when signed in", async () => {
    status("signedIn");
    await render(
      <SessionGuard redirectTo="/entrar">
        <Text>secret</Text>
      </SessionGuard>,
    );
    expect(screen.getByText("secret")).toBeTruthy();
  });

  it("renders nothing while loading", async () => {
    status("loading");
    await render(
      <SessionGuard redirectTo="/entrar">
        <Text>secret</Text>
      </SessionGuard>,
    );
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.queryByText(/redirect/)).toBeNull();
  });

  it("redirects when signed out", async () => {
    status("signedOut");
    await render(
      <SessionGuard redirectTo="/entrar">
        <Text>secret</Text>
      </SessionGuard>,
    );
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.getByText("redirect:/entrar")).toBeTruthy();
  });
});
