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
    tripName: "Kioto",
    actorName: "Ana",
    role: null,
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

/** Pinta `ui` con la sesión guardada, `SessionProvider` y react-query (sin reintentos). */
export async function renderApp(ui: ReactElement) {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <SessionProvider>{ui}</SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}
