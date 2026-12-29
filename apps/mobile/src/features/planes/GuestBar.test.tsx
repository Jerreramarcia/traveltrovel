import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { GuestBar } from "./GuestBar";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

describe("GuestBar", () => {
  it("has only Descubrir and Entrar", async () => {
    await render(<GuestBar selected bottomInset={0} />);
    const labels = screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel as string);
    expect(labels).toEqual(["Descubrir", "Entrar"]);
    expect(screen.getByRole("tab", { name: "Descubrir" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it("Entrar leads to the sign-in screen", async () => {
    await render(<GuestBar selected bottomInset={0} />);
    await fireEvent.press(screen.getByRole("tab", { name: "Entrar" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/entrar");
  });

  it("Descubrir, when it is not the current one, goes there", async () => {
    await render(<GuestBar selected={false} bottomInset={0} />);
    await fireEvent.press(screen.getByRole("tab", { name: "Descubrir" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/descubrir");
  });
});
