import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { PlanSummary } from "./api";

// Datos de los tests de Descubrir y Buscar. Requieren `jest.mock("../../lib/api")` y un almacén
// seguro en memoria (`secureStoreMock`).

export const planId = (n: number) => `f6a00000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export function planFixture(n: number, overrides: Partial<PlanSummary> = {}): PlanSummary {
  return {
    id: planId(n),
    title: `Plan ${String(n)}`,
    city: "Lisboa",
    country: "PT",
    days: 3,
    stops: 12,
    categories: ["cultura"],
    author: { kind: "app", name: "TravelTrovel" },
    uses: 0,
    cover: null,
    featured: true,
    ...overrides,
  };
}

/** Lisboa (3 días, cultura y gastronomía), Kioto (4, cultura y escapadas) y Marrakech (3, a pie). */
export function plansFixture(): PlanSummary[] {
  return [
    planFixture(1, {
      title: "Lisboa en 3 días",
      days: 3,
      categories: ["cultura", "gastronomia"],
      uses: 126,
      author: { kind: "profile", name: "Marta R." },
    }),
    planFixture(2, {
      title: "Kioto en 4 días",
      city: "Kioto",
      country: "JP",
      days: 4,
      categories: ["cultura", "escapadas"],
    }),
    planFixture(3, {
      title: "Marrakech en 3 días",
      city: "Marrakech",
      country: "MA",
      categories: ["a-pie"],
    }),
  ];
}

/** Pinta `ui` sin sesión (o con ella, `signedIn`), con react-query sin reintentos. */
export async function renderApp(ui: ReactElement, { signedIn = false } = {}) {
  await sessionStore.clear();
  if (signedIn) await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <SessionProvider>{ui}</SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}
