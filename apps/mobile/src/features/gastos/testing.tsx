import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { Trip } from "../viajes";
import type { Balances, Expense, ExpensesSummary } from "./api";
import { clearOutbox, readOutbox } from "./offline/outbox";

// Utilidades de los tests de gastos. Requieren `jest.mock("../../lib/api")` y un almacén seguro
// en memoria (`secureStoreMock`). Los datos son los del boceto de Saldos: 148,30 € en total, te
// deben 35,57 € (Ana 9,13 € y Luis 26,44 €).

export const TRIP_ID = "0190a000-0000-7000-8000-000000000001";
export const ME_ID = "0190a000-0000-7000-8000-0000000000e1";
export const ANA_ID = "0190a000-0000-7000-8000-0000000000e2";
export const LUIS_ID = "0190a000-0000-7000-8000-0000000000e3";
export const SETTLEMENT_ID = "0190a000-0000-7000-8000-0000000000d1";

export const eur = (amountMinor: number) => ({ amountMinor, currency: "EUR" as const });

export function tripFixture(overrides: Partial<Trip> = {}): Trip {
  return {
    id: TRIP_ID,
    name: "Kioto",
    destination: {
      name: "Kioto",
      address: "Kioto, Japón",
      lat: 35.0116,
      lng: 135.7681,
      source: "search",
      ref: "R-1",
    },
    timeZone: "UTC",
    startDate: "2030-10-14",
    endDate: "2030-10-17",
    status: "upcoming",
    archived: false,
    dayCount: 1,
    stopCount: 0,
    myRole: "organizer",
    currency: "EUR",
    plan: null,
    days: [{ dayNumber: 1, date: "2030-10-14", stops: [] }],
    ...overrides,
  };
}

export function travelersFixture() {
  const member = (
    participantId: string,
    name: string,
    role: "organizer" | "traveler" | "guest",
  ) => ({
    participantId,
    name,
    role,
    isMe: participantId === ME_ID,
    contact: null,
    claimedFromName: null,
  });
  return {
    members: [
      member(ME_ID, "Juanma", "organizer"),
      member(ANA_ID, "Ana", "traveler"),
      member(LUIS_ID, "Luis", "guest"),
    ],
    pending: [],
  };
}

export function balancesFixture(overrides: Partial<Balances> = {}): Balances {
  return {
    currency: "EUR",
    total: eur(14830),
    myShare: eur(4943),
    people: [
      { participantId: ME_ID, name: "Juanma", kind: "member", active: true, balance: eur(3557) },
      { participantId: ANA_ID, name: "Ana", kind: "member", active: true, balance: eur(-913) },
      { participantId: LUIS_ID, name: "Luis", kind: "guest", active: true, balance: eur(-2644) },
    ],
    transfers: [
      { from: ANA_ID, to: ME_ID, amount: eur(913) },
      { from: LUIS_ID, to: ME_ID, amount: eur(2644) },
    ],
    settlements: [],
    ...overrides,
  };
}

export function summaryFixture(overrides: Partial<ExpensesSummary> = {}): ExpensesSummary {
  const person = { participantId: ME_ID, name: "Juanma", active: true };
  const base = {
    tripId: TRIP_ID,
    version: 1,
    category: "food" as const,
    rate: null,
    rateDate: null,
    rateSource: "provider" as const,
    spentAt: "2030-10-14T10:00:00.000Z",
    paidBy: person,
    stopId: null,
    splitMode: "equal" as const,
    createdBy: { participantId: ME_ID, name: "Juanma" },
    updatedBy: null,
    createdAt: "2030-10-14T10:00:00.000Z",
    updatedAt: "2030-10-14T10:00:00.000Z",
  };
  const share = (participantId: string, name: string, amountMinor: number) => ({
    participantId,
    name,
    active: true,
    amount: eur(amountMinor),
    converted: eur(amountMinor),
  });
  return {
    currency: "EUR",
    total: eur(14830),
    today: eur(5010),
    byCategory: [
      { category: "food", total: eur(5210) },
      { category: "activities", total: eur(3500) },
    ],
    myBalance: eur(3557),
    recent: [
      {
        ...base,
        id: "0190a000-0000-7000-8000-0000000000c1",
        description: "Ceremonia del té",
        category: "activities",
        amount: eur(3500),
        converted: eur(3500),
        shares: [share(ME_ID, "Juanma", 1750), share(ANA_ID, "Ana", 1750)],
      },
      {
        ...base,
        id: "0190a000-0000-7000-8000-0000000000c2",
        description: "Desayuno en Nishiki",
        amount: { amountMinor: 1800, currency: "JPY" },
        converted: eur(1090),
        rate: "0.006055555556",
        rateDate: "2030-10-14",
        shares: [share(ME_ID, "Juanma", 545), share(ANA_ID, "Ana", 545)],
      },
    ],
    ...overrides,
  };
}

export const EXPENSE_ID = "0190a000-0000-7000-8000-0000000000c1";

/** «Ceremonia del té», 35,00 € pagado por Juanma entre él y Ana (el primero de `summaryFixture`). */
export function expenseFixture(overrides: Partial<Expense> = {}): Expense {
  const [first] = summaryFixture().recent;
  if (first === undefined) throw new Error("summaryFixture sin gastos");
  return { ...first, ...overrides };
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

/** Cuenta de la sesión de prueba: dueña de la cola de cambios. */
export const PROFILE_ID = sessionFixture().user.id;

/** Vacía la cola de cambios de la cuenta de prueba (memoria y almacén). */
export async function resetOutbox(): Promise<void> {
  await clearOutbox(PROFILE_ID);
}

/** La cola de cambios de la cuenta de prueba. */
export const outboxOf = () => readOutbox(PROFILE_ID);
