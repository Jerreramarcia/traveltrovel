import { createApiClient } from "@app/contracts/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { getApiClient } from "../../lib/api";
import { useSystemStatus } from "./useSystemStatus";

jest.mock("../../lib/api");

function apiResponds(status: number, body: unknown, rawBody?: string) {
  jest.mocked(getApiClient).mockReturnValue(
    createApiClient("http://api.test", {
      fetch: () =>
        new Response(rawBody ?? JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
    }),
  );
}

async function renderStatusHook() {
  // gcTime: Infinity no programa el temporizador de limpieza, que deja a Jest sin salir.
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return await renderHook(() => useSystemStatus(), { wrapper });
}

describe("useSystemStatus", () => {
  it("returns the status when the API answers 200", async () => {
    apiResponds(200, { status: "ok", minAppVersion: "0.1.0", environment: "local" });
    const { result } = await renderStatusHook();
    await waitFor(() => {
      expect(result.current.data).toEqual({
        status: "ok",
        minAppVersion: "0.1.0",
        environment: "local",
      });
    });
  });

  it("treats a 503 as a degraded status, not as a failed query", async () => {
    apiResponds(503, { status: "degraded", minAppVersion: null, environment: "local" });
    const { result } = await renderStatusHook();
    await waitFor(() => {
      expect(result.current.data?.status).toBe("degraded");
    });
    expect(result.current.isError).toBe(false);
  });

  it("fails the query when the API answers 500", async () => {
    apiResponds(500, { error: { code: "INTERNAL_ERROR", message: "Error interno" } });
    const { result } = await renderStatusHook();
    // `retry: 1` reintenta una vez (1 s de espera) antes de dar el error.
    await waitFor(
      () => {
        expect(result.current.isError).toBe(true);
      },
      { timeout: 3000 },
    );
  });

  it.each([
    ["a JSON string", '"oops"'],
    ["an empty body", ""],
  ])("fails the query, without a TypeError, on a 503 with %s", async (_label, rawBody) => {
    apiResponds(503, undefined, rawBody);
    const { result } = await renderStatusHook();
    await waitFor(
      () => {
        expect(result.current.isError).toBe(true);
      },
      { timeout: 3000 },
    );
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error).not.toBeInstanceOf(TypeError);
  });
});
