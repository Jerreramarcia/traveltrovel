import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { AppNotification, NotificationPage } from "./api";

// Utilidades de los tests de notificaciones. Requieren `jest.mock("../../lib/api")` y un almacén
// seguro en memoria (`secureStoreMock`).

export const USER_ID = sessionFixture().user.id;
export const KIOTO_ID = "0190a000-0000-7000-8000-000000000001";
export const LISBOA_ID = "0190a000-0000-7000-8000-000000000002";

let counter = 0;

/** Aviso de ejemplo: Ana se ha unido a Kioto hace 20 minutos, sin leer. */
export function notificationFixture(overrides: Partial<AppNotification> = {}): AppNotification {
  counter += 1;
  return {
    id: `0190b000-0000-7000-8000-${String(counter).padStart(12, "0")}`,
    type: "member_joined",
    tripId: KIOTO_ID,
    planId: null,
    tripName: "Kioto",
    actorName: "Ana",
    role: null,
    detail: null,
    createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
    read: false,
    ...overrides,
  };
}

export function pageFixture(
  items: AppNotification[],
  nextCursor: string | null = null,
): NotificationPage {
  return { items, nextCursor };
}

/** Cliente de react-query de los tests, sin reintentos. */
export const testQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

/**
 * Pinta `ui` con la sesión guardada, `SessionProvider` y react-query. `client` sirve para
 * empezar con datos en la caché (una visita anterior).
 */
export async function renderApp(ui: ReactElement, client: QueryClient = testQueryClient()) {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const view = await render(
    <QueryClientProvider client={client}>
      <SessionProvider>{ui}</SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}
