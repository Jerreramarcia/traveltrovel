import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { IconBadge } from "./IconBadge";
import { colors, stateBadge } from "./tokens";

describe("IconBadge", () => {
  it("es un círculo de 72 con fondo del tono y no se anuncia", async () => {
    await render(<IconBadge icon="mail" testID="badge" />);
    const badge = screen.getByTestId("badge");
    const style = StyleSheet.flatten(badge.props.style) as Record<string, unknown>;
    expect(style).toMatchObject({
      width: stateBadge.size,
      minHeight: stateBadge.size,
      borderRadius: stateBadge.radius,
      backgroundColor: colors.accentLight,
    });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([
    ["danger", colors.dangerLight],
    ["neutral", colors.border],
    ["warning", colors.warningLight],
  ] as const)("el tono %s cambia el fondo", async (tone, background) => {
    await render(<IconBadge icon="alert-triangle" tone={tone} testID="badge" />);
    const style = StyleSheet.flatten(screen.getByTestId("badge").props.style) as {
      backgroundColor: string;
    };
    expect(style.backgroundColor).toBe(background);
  });
});
