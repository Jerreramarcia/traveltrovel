import type { Query } from "@tanstack/react-query";
import { shouldPersistQuery } from "./persistence";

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
});
