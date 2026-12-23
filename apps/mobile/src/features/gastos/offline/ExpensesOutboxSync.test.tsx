import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { setNetwork } from "../../../lib/offlineTesting";
import { ExpensesOutboxSync } from "./ExpensesOutboxSync";
import { syncOutbox } from "./syncOutbox";

// La cola de gastos se envía sola: al abrir con red, al volver la red y al volver la app a primer
// plano. Sin red o sin sesión, nunca.

jest.mock("./syncOutbox", () => ({ syncOutbox: jest.fn(() => Promise.resolve()) }));
let mockProfileId: string | null = "perfil-1";
jest.mock("./useOutbox", () => ({ useProfileId: () => mockProfileId }));

const sync = jest.mocked(syncOutbox);
let appStateListeners: ((state: AppStateStatus) => void)[] = [];

beforeEach(async () => {
  mockProfileId = "perfil-1";
  appStateListeners = [];
  sync.mockClear();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    appStateListeners.push(listener);
    return {
      remove: () => {
        appStateListeners = appStateListeners.filter((other) => other !== listener);
      },
    };
  });
  await setNetwork({ online: true });
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function renderSync() {
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <ExpensesOutboxSync />
    </QueryClientProvider>,
  );
}

const toForeground = async () => {
  await act(async () => {
    await Promise.resolve();
    for (const listener of appStateListeners) listener("active");
  });
};

describe("ExpensesOutboxSync", () => {
  it("al abrir con red, envía la cola de la cuenta", async () => {
    await renderSync();
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync.mock.calls[0]?.[0]).toBe("perfil-1");
  });

  it("sin red no envía; al volver la red, sí", async () => {
    await setNetwork({ online: false });
    await renderSync();
    expect(sync).not.toHaveBeenCalled();
    await setNetwork({ online: true });
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync.mock.calls[0]?.[0]).toBe("perfil-1");
  });

  it("al volver la app a primer plano con red, vuelve a enviar", async () => {
    await renderSync();
    sync.mockClear();
    await toForeground();
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("sin red, volver a primer plano no envía nada", async () => {
    await renderSync();
    await setNetwork({ online: false });
    sync.mockClear();
    await toForeground();
    expect(sync).not.toHaveBeenCalled();
  });

  it("al cortarse la red, el envío en curso se para", async () => {
    await renderSync();
    const isActive = sync.mock.calls[0]?.[1]?.isActive;
    expect(isActive?.()).toBe(true);
    await setNetwork({ online: false });
    expect(isActive?.()).toBe(false);
  });

  describe("tras un 429", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });
    const rateLimited = async (retryAfter: number | undefined) => {
      await act(async () => {
        await Promise.resolve();
        sync.mock.calls[0]?.[1]?.onRateLimited?.(retryAfter);
      });
    };

    it("vuelve a enviar pasado Retry-After", async () => {
      await renderSync();
      await rateLimited(5);
      sync.mockClear();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(4_999);
      });
      expect(sync).not.toHaveBeenCalled();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(sync).toHaveBeenCalledTimes(1);
    });

    it("sin Retry-After, pasados 60 s", async () => {
      await renderSync();
      await rateLimited(undefined);
      sync.mockClear();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(59_999);
      });
      expect(sync).not.toHaveBeenCalled();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(sync).toHaveBeenCalledTimes(1);
    });

    it("al desmontar o al cerrar sesión, la reanudación se cancela", async () => {
      const view = await render(
        <QueryClientProvider client={new QueryClient()}>
          <ExpensesOutboxSync />
        </QueryClientProvider>,
      );
      await rateLimited(5);
      await view.unmount();
      sync.mockClear();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60_000);
      });
      expect(sync).not.toHaveBeenCalled();

      await renderSync();
      sync.mock.calls[0]?.[1]?.onRateLimited?.(5);
      mockProfileId = null;
      await setNetwork({ online: false });
      await setNetwork({ online: true });
      sync.mockClear();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60_000);
      });
      expect(sync).not.toHaveBeenCalled();
    });
  });

  it("sin sesión no envía nada", async () => {
    mockProfileId = null;
    await renderSync();
    await toForeground();
    expect(sync).not.toHaveBeenCalled();
  });
});
