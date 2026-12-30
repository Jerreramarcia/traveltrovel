import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";
import { ToastProvider, useToast, type ToastOptions } from "./toast";

function Caller({ name, options }: { name: string; options: ToastOptions }) {
  const { show } = useToast();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={() => {
        show(options);
      }}
    >
      <Text>{name}</Text>
    </Pressable>
  );
}

const onView = jest.fn();

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};

const advance = async (ms: number) => {
  await act(() => {
    jest.advanceTimersByTime(ms);
  });
};

beforeEach(async () => {
  jest.useFakeTimers();
  onView.mockClear();
  await render(
    <ToastProvider>
      <Caller name="uno" options={{ message: "Primero" }} />
      <Caller
        name="dos"
        options={{ message: "Segundo", action: { label: "Ver", onPress: onView } }}
      />
      <Caller name="corto" options={{ message: "Corto", durationMs: 1000 }} />
    </ToastProvider>,
  );
});

afterEach(() => {
  jest.useRealTimers();
});

describe("useToast", () => {
  it("un aviso nuevo sustituye al anterior y se va a los 4000 ms", async () => {
    await press("uno");
    await advance(3000);
    await press("dos");
    expect(screen.queryByText("Primero")).toBeNull();
    expect(screen.getByText("Segundo")).toBeTruthy();
    await advance(3999);
    expect(screen.getByText("Segundo")).toBeTruthy();
    await advance(1);
    expect(screen.queryByText("Segundo")).toBeNull();
  });

  it("respeta durationMs", async () => {
    await press("corto");
    await advance(999);
    expect(screen.getByText("Corto")).toBeTruthy();
    await advance(1);
    expect(screen.queryByText("Corto")).toBeNull();
  });

  it("la acción cierra el aviso y llama a onPress", async () => {
    await press("dos");
    await press("Ver");
    expect(onView).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Segundo")).toBeNull();
  });
});
