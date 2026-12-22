import { act, renderHook } from "@testing-library/react-native";
import { usePullToRefresh, useRefetchOnFocus } from "./refresh";

// `useFocusEffect` se simula guardando el efecto para dispararlo a mano (un «foco» cada vez).
let focus: (() => void) | undefined;
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    focus = effect;
  },
}));

describe("usePullToRefresh", () => {
  it("is refreshing until both refetchers settle, even if one rejects", async () => {
    let resolveA: () => void = () => undefined;
    let rejectB: (error: Error) => void = () => undefined;
    const a = jest.fn(() => new Promise<void>((resolve) => (resolveA = resolve)));
    const b = jest.fn(() => new Promise<void>((_, reject) => (rejectB = reject)));
    const { result } = await renderHook(() => usePullToRefresh([a, b]));
    expect(result.current.refreshing).toBe(false);

    await act(() => {
      result.current.onRefresh();
    });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(result.current.refreshing).toBe(true);

    await act(async () => {
      resolveA();
      await Promise.resolve();
    });
    expect(result.current.refreshing).toBe(true);

    await act(async () => {
      rejectB(new Error("fallo"));
      await Promise.resolve();
    });
    expect(result.current.refreshing).toBe(false);
  });
});

describe("useRefetchOnFocus", () => {
  it("does not refetch on the first focus, but does on the second", async () => {
    const refetch = jest.fn();
    await renderHook(() => {
      useRefetchOnFocus(refetch);
    });
    await act(() => {
      focus?.();
    });
    expect(refetch).not.toHaveBeenCalled();
    await act(() => {
      focus?.();
    });
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
