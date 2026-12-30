import { createApiClient } from "@app/contracts/client";
import { act, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { getApiClient, getUploadClient } from "./api";
import type { StoredSession } from "./session";

// Utilidades de los tests de las pantallas de acceso. Requieren `jest.mock(".../lib/api")`.

export type RecordedCall = {
  key: string;
  body: unknown;
  auth: string | null;
  search: string;
  /** La cabecera `Idempotency-Key`, si la petición la lleva. */
  idempotencyKey?: string;
  /** La cabecera `If-Match`, si la petición la lleva. */
  ifMatch?: string;
};

export function reply(status: number, body?: unknown): Response {
  return body === undefined
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
}

export function apiError(status: number, code: string): Response {
  return reply(status, { error: { code, message: "mensaje del servidor" } });
}

export function sessionFixture(overrides: Partial<StoredSession> = {}): StoredSession {
  return {
    accessToken: "access-1",
    accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
    refreshToken: "refresh-1",
    user: { id: "5b0f2a0e-0000-4000-8000-000000000001", emailVerified: true },
    isNewUser: false,
    ...overrides,
  };
}

/**
 * Falso servidor tras el cliente tipado real: las rutas se indican como `"POST /v1/..."`.
 * `routes` se puede modificar entre llamadas; `calls` guarda todo lo que se pidió.
 */
export function installFakeApi(
  routes: Record<string, () => Response | Promise<Response>>,
): RecordedCall[] {
  const calls: RecordedCall[] = [];
  const client = createApiClient("http://api.test", {
    fetch: async (request) => {
      const url = new URL(request.url);
      const key = `${request.method} ${url.pathname}`;
      const text = await request.clone().text();
      // Una subida (`multipart/form-data`) se guarda como texto: no es JSON.
      const isJson = !(request.headers.get("content-type") ?? "").startsWith("multipart/");
      calls.push({
        key,
        body: text === "" ? undefined : isJson ? (JSON.parse(text) as unknown) : text,
        auth: request.headers.get("authorization"),
        search: url.search,
        ...(request.headers.has("idempotency-key")
          ? { idempotencyKey: request.headers.get("idempotency-key") ?? "" }
          : {}),
        ...(request.headers.has("if-match")
          ? { ifMatch: request.headers.get("if-match") ?? "" }
          : {}),
      });
      return (await routes[key]?.()) ?? reply(404, { error: { code: "NOT_FOUND", message: "" } });
    },
  });
  jest.mocked(getApiClient).mockReturnValue(client);
  // Las subidas van por su propio cliente (otro plazo): aquí, el mismo falso servidor.
  jest.mocked(getUploadClient).mockReturnValue(client);
  return calls;
}

/**
 * Hace el «deslizar para recargar» de la pantalla pintada: dispara el `onRefresh` del
 * `refreshControl` del primer scroll que lo lleve. Falla si ninguno lo lleva.
 */
export async function pullToRefresh(): Promise<void> {
  const [scroll] = screen.container.queryAll((node) => node.props["refreshControl"] !== undefined);
  if (scroll === undefined) throw new Error("ningún scroll con refreshControl");
  const control = scroll.props["refreshControl"] as ReactElement<{ onRefresh: () => void }>;
  await act(async () => {
    control.props.onRefresh();
    await Promise.resolve();
  });
}
