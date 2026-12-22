import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import "../lib/i18n";
import { AuthScreen, actionHitSlop, TextAction } from "./AuthScreen";
import { useGoBack } from "../navigation/useGoBack";

const mockRouter = {
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(),
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

function Screen({ fallback }: { fallback: "/entrar" | "/" }) {
  const goBack = useGoBack(fallback);
  return (
    <AuthScreen title="Título" label="Etiqueta" onBack={goBack}>
      {null}
    </AuthScreen>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("círculo volver", () => {
  it("con historial vuelve atrás", async () => {
    mockRouter.canGoBack.mockReturnValue(true);
    await render(<Screen fallback="/entrar" />);
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it.each(["/entrar", "/"] as const)("sin historial va a %s", async (fallback) => {
    mockRouter.canGoBack.mockReturnValue(false);
    await render(<Screen fallback={fallback} />);
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).toHaveBeenCalledWith(fallback);
  });
});

describe("TextAction", () => {
  it.each(["body", "label", "small"] as const)(
    "el tamaño %s tiene una zona táctil de al menos 44",
    async (size) => {
      await render(<TextAction label="Acción" size={size} onPress={() => {}} />);
      const { hitSlop } = screen.getByRole("button", { name: "Acción" }).props as {
        hitSlop: { top: number; bottom: number };
      };
      const slop = actionHitSlop(size);
      expect(hitSlop.top).toBe(slop.top);
      const text = StyleSheet.flatten(screen.getByText("Acción").props.style) as {
        lineHeight: number;
      };
      expect(text.lineHeight + hitSlop.top + hitSlop.bottom).toBeGreaterThanOrEqual(44);
    },
  );

  it("deshabilitada expone el estado y no responde", async () => {
    const onPress = jest.fn();
    await render(<TextAction label="Acción" disabled onPress={onPress} />);
    const button = screen.getByRole("button", { name: "Acción" });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});
