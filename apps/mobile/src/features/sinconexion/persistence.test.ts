import { type Query, QueryClient } from "@tanstack/react-query";
import { forgetMissingTrips, keepPersistedQueries, shouldPersistQuery } from "./persistence";

// Qué consultas se guardan en el móvil: nunca las que llevan el token de una invitación.

const TRIP = "0190a000-0000-7000-8000-000000000001";
const query = (queryKey: unknown[]) =>
  ({ queryKey, state: { data: { ok: true }, status: "success" } }) as unknown as Pick<
    Query,
    "queryKey" | "state"
  >;

describe("shouldPersistQuery", () => {
  it("guarda los viajeros del grupo", () => {
    expect(shouldPersistQuery(query(["grupo", TRIP, "viajeros"]))).toBe(true);
  });

  it("nunca guarda las invitaciones del viaje: sus URLs llevan el token", () => {
    expect(shouldPersistQuery(query(["grupo", TRIP, "invitaciones"]))).toBe(false);
  });

  it("nunca guarda la vista previa de una invitación (el token va en la clave)", () => {
    expect(shouldPersistQuery(query(["grupo", "invitacion", "token-secreto"]))).toBe(false);
  });

  const OWNER = "5b0f2a0e-0000-4000-8000-000000000001";
  const PLAN = "f6a00000-0000-4000-8000-000000000001";
  const withData = (queryKey: unknown[], data: unknown) =>
    ({ queryKey, state: { data, status: "success" } }) as unknown as Pick<
      Query,
      "queryKey" | "state"
    >;

  it("guarda los planes, lugares y listas guardados de la cuenta", () => {
    expect(shouldPersistQuery(query(["guardados", OWNER, "planes"]))).toBe(true);
    expect(shouldPersistQuery(query(["guardados", OWNER, "lugares"]))).toBe(true);
    expect(shouldPersistQuery(query(["guardados", OWNER, "listas"]))).toBe(true);
  });

  it("de los planes guarda solo la ficha de uno guardado, nunca las listas de Descubrir ni Buscar", () => {
    expect(shouldPersistQuery(withData(["planes", OWNER, "plan", PLAN], { saved: true }))).toBe(
      true,
    );
    expect(shouldPersistQuery(withData(["planes", OWNER, "plan", PLAN], { saved: false }))).toBe(
      false,
    );
    expect(shouldPersistQuery(withData(["planes", OWNER, "lista", {}], { pages: [] }))).toBe(false);
  });
});

describe("forgetMissingTrips", () => {
  it("no toma por un viaje la cuenta que va en la clave de los planes guardados", () => {
    const client = new QueryClient();
    const owner = "5b0f2a0e-0000-4000-8000-000000000001";
    client.setQueryData(["guardados", owner, "planes"], { plans: [] });
    client.setQueryData(["planes", owner, "plan", "x"], { saved: true });
    forgetMissingTrips(client, owner, []);
    expect(client.getQueryData(["guardados", owner, "planes"])).toBeDefined();
    expect(client.getQueryData(["planes", owner, "plan", "x"])).toBeDefined();
  });
});

describe("keepPersistedQueries", () => {
  const FIVE_MINUTES_AND_MORE = 10 * 60 * 1000;

  function setup() {
    jest.useFakeTimers();
    const client = new QueryClient();
    keepPersistedQueries(client);
    return client;
  }
  afterEach(() => {
    jest.useRealTimers();
  });

  it("a saved plan's page stays in memory; discover, search and unsaved pages are collected", () => {
    const client = setup();
    client.setQueryData(["planes", "me", "plan", "saved"], { saved: true });
    client.setQueryData(["planes", "me", "plan", "seen"], { saved: false });
    client.setQueryData(["planes", "me", "descubrir"], { plans: [] });
    client.setQueryData(["planes", "me", "buscar", "lisboa"], { plans: [] });
    client.setQueryData(["guardados", "me", "planes"], []);
    client.setQueryData(["viajes", "t1"], { id: "t1" });
    jest.advanceTimersByTime(FIVE_MINUTES_AND_MORE);
    const left = client
      .getQueryCache()
      .findAll()
      .map((query) => query.queryKey.join("/"));
    expect(left.sort()).toEqual(["guardados/me/planes", "planes/me/plan/saved", "viajes/t1"]);
  });

  it("a page that becomes saved later is kept; it stays until it is collected like any other", () => {
    const client = setup();
    client.setQueryData(["planes", "me", "plan", "p"], { saved: false });
    client.setQueryData(["planes", "me", "plan", "p"], { saved: true });
    jest.advanceTimersByTime(FIVE_MINUTES_AND_MORE);
    expect(client.getQueryData(["planes", "me", "plan", "p"])).toEqual({ saved: true });
  });
});
