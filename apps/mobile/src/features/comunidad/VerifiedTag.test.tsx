import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { VerifiedTag } from "./VerifiedTag";

describe("VerifiedTag", () => {
  it("es la etiqueta «Plan probado» y al tocarla avisa", async () => {
    const onPress = jest.fn();
    await render(<VerifiedTag onPress={onPress} />);
    const tag = screen.getByRole("button", { name: "Plan probado. Qué significa" });
    expect(screen.getByText("Plan probado")).toBeOnTheScreen();
    await fireEvent.press(tag);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("sin onPress es solo texto", async () => {
    await render(<VerifiedTag />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Plan probado")).toBeOnTheScreen();
  });
});
