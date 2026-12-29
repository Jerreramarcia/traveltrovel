import { QueryClient } from "@tanstack/react-query";
import { cancelResume, RATE_LIMIT_WAIT_S, scheduleResume, startSync } from "./resumeSync";
import { syncOutbox } from "./syncOutbox";

// Un único temporizador para reanudar la cola tras un 429, lo lance quien lo lance (la raíz de la
// app o un cambio hecho desde una pantalla).

jest.mock("./syncOutbox", () => ({ syncOutbox: jest.fn(() => Promise.resolve()) }));

const sync = jest.mocked(syncOutbox);
const client = new QueryClient();

beforeEach(() => {
  jest.useFakeTimers();
  sync.mockClear();
});

afterEach(() => {
  cancelResume();
  jest.useRealTimers();
});

describe("startSync", () => {
  it("envía la cola de la cuenta", () => {
    startSync("perfil-1", client);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync.mock.calls[0]).toEqual([
      "perfil-1",
      expect.objectContaining({ queryClient: client }),
    ]);
  });

  it("un 429 programa la reanudación pasado Retry-After, con el mismo temporizador", async () => {
    startSync("perfil-1", client);
    sync.mock.calls[0]?.[1]?.onRateLimited?.(5);
    sync.mockClear();
    await jest.advanceTimersByTimeAsync(4_999);
    expect(sync).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledTimes(1);
    // Si la reanudación vuelve a topar con el límite, se programa otra.
    sync.mock.calls[0]?.[1]?.onRateLimited?.(undefined);
    sync.mockClear();
    await jest.advanceTimersByTimeAsync(RATE_LIMIT_WAIT_S * 1000);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("dos 429 seguidos dejan una sola reanudación", async () => {
    scheduleResume("perfil-1", client, 5);
    scheduleResume("perfil-1", client, 10);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("cancelar la reanudación la quita", async () => {
    scheduleResume("perfil-1", client, 5);
    cancelResume();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(sync).not.toHaveBeenCalled();
  });
});
