import { describe, expect, it } from "vitest";
import { bookingInput, setupCartera, TRIP_ID } from "../testing/use-case-setup.js";
import {
  createBooking,
  deleteBooking,
  getBooking,
  listBookings,
  updateBooking,
} from "./booking-use-cases.js";

const code = (e: unknown) => (e as { code?: string; status?: number }).code;
const status = (e: unknown) => (e as { status?: number }).status;

async function rejects(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (error) {
    return error;
  }
  throw new Error("se esperaba un error");
}

describe("createBooking", () => {
  it("guarda la reserva con su autor y la devuelve con files vacío", async () => {
    const { deps, ana } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    expect(b).toMatchObject({
      tripId: TRIP_ID,
      title: "Vuelo Madrid → Osaka",
      visibility: "group",
      files: [],
      createdBy: { name: "Ana" },
      mine: true,
    });
    expect(await listBookings(deps, ana, TRIP_ID)).toHaveLength(1);
  });

  it("viewer y spender crean una reserva privada (sí) pero no una del grupo (403)", async () => {
    const { deps, sol, vera } = setupCartera();
    for (const who of [sol, vera]) {
      const priv = await createBooking(deps, who, TRIP_ID, bookingInput({ visibility: "private" }));
      expect(priv.visibility).toBe("private");
      const error = await rejects(createBooking(deps, who, TRIP_ID, bookingInput()));
      expect(code(error)).toBe("FORBIDDEN");
      expect(status(error)).toBe(403);
    }
  });

  it("quien no es miembro activo recibe 404", async () => {
    const { deps, zed, members, tom } = setupCartera();
    expect(code(await rejects(createBooking(deps, zed, TRIP_ID, bookingInput())))).toBe(
      "NOT_FOUND",
    );
    members.leave(TRIP_ID, tom);
    expect(code(await rejects(listBookings(deps, tom, TRIP_ID)))).toBe("NOT_FOUND");
  });

  it("mismo id y contenido dos veces: una sola reserva y la misma respuesta", async () => {
    const { deps, ana } = setupCartera();
    const id = "01900000-0000-7000-8000-000000000001";
    const first = await createBooking(deps, ana, TRIP_ID, bookingInput({ id }));
    const again = await createBooking(deps, ana, TRIP_ID, bookingInput({ id }));
    expect(again).toEqual(first);
    expect(first.id).toBe(id);
    expect(await listBookings(deps, ana, TRIP_ID)).toHaveLength(1);
  });

  it("mismo id con otro contenido u otro autor: 409 ID_CONFLICT sin detalles", async () => {
    const { deps, ana, tom } = setupCartera();
    const id = "01900000-0000-7000-8000-000000000002";
    await createBooking(deps, ana, TRIP_ID, bookingInput({ id }));
    const other = await rejects(
      createBooking(deps, ana, TRIP_ID, bookingInput({ id, title: "Otro" })),
    );
    expect(code(other)).toBe("ID_CONFLICT");
    expect(status(other)).toBe(409);
    expect((other as { details?: unknown }).details).toBeUndefined();
    expect(code(await rejects(createBooking(deps, tom, TRIP_ID, bookingInput({ id }))))).toBe(
      "ID_CONFLICT",
    );
  });
});

describe("reserva privada de otra persona (foco de revisión 3)", () => {
  it("no sale en la lista; detalle, editar y borrar dan 404, también para el organizador", async () => {
    const { deps, ana, tom } = setupCartera();
    const priv = await createBooking(deps, tom, TRIP_ID, bookingInput({ visibility: "private" }));
    const group = await createBooking(deps, tom, TRIP_ID, bookingInput({ title: "Hotel" }));

    expect((await listBookings(deps, ana, TRIP_ID)).map((b) => b.id)).toEqual([group.id]);
    expect((await listBookings(deps, tom, TRIP_ID)).map((b) => b.id).sort()).toEqual(
      [priv.id, group.id].sort(),
    );
    for (const attempt of [
      getBooking(deps, ana, TRIP_ID, priv.id),
      updateBooking(deps, ana, TRIP_ID, priv.id, bookingInput({ visibility: "private" })),
      deleteBooking(deps, ana, TRIP_ID, priv.id),
    ]) {
      const error = await rejects(attempt);
      expect(code(error)).toBe("NOT_FOUND");
      expect(status(error)).toBe(404);
    }
    expect((await getBooking(deps, tom, TRIP_ID, priv.id)).mine).toBe(true);
  });
});

describe("updateBooking y deleteBooking", () => {
  it("traveler edita una del grupo de otra persona", async () => {
    const { deps, ana, tom } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    const updated = await updateBooking(
      deps,
      tom,
      TRIP_ID,
      b.id,
      bookingInput({ title: "Vuelo cambiado", locator: null }),
    );
    expect(updated).toMatchObject({ title: "Vuelo cambiado", locator: null, mine: false });
    expect(updated.createdBy).toEqual({ name: "Ana" });
  });

  it("spender no edita ni borra una del grupo (403)", async () => {
    const { deps, ana, sol } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    expect(code(await rejects(updateBooking(deps, sol, TRIP_ID, b.id, bookingInput())))).toBe(
      "FORBIDDEN",
    );
    expect(code(await rejects(deleteBooking(deps, sol, TRIP_ID, b.id)))).toBe("FORBIDDEN");
  });

  it("viewer no pasa su reserva privada al grupo (403)", async () => {
    const { deps, vera } = setupCartera();
    const b = await createBooking(deps, vera, TRIP_ID, bookingInput({ visibility: "private" }));
    expect(code(await rejects(updateBooking(deps, vera, TRIP_ID, b.id, bookingInput())))).toBe(
      "FORBIDDEN",
    );
  });

  it("solo quien la creó pasa al privado una del grupo; otra persona, 403", async () => {
    const { deps, ana, tom } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    const error = await rejects(
      updateBooking(deps, tom, TRIP_ID, b.id, bookingInput({ visibility: "private" })),
    );
    expect(code(error)).toBe("FORBIDDEN");
    await updateBooking(deps, ana, TRIP_ID, b.id, bookingInput({ visibility: "private" }));
    expect(await listBookings(deps, tom, TRIP_ID)).toEqual([]);
    expect((await getBooking(deps, ana, TRIP_ID, b.id)).mine).toBe(true);
  });

  it("borrar quita la reserva; en otro viaje da 404", async () => {
    const { deps, ana, zed } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    expect(code(await rejects(deleteBooking(deps, zed, TRIP_ID, b.id)))).toBe("NOT_FOUND");
    await deleteBooking(deps, ana, TRIP_ID, b.id);
    expect(code(await rejects(getBooking(deps, ana, TRIP_ID, b.id)))).toBe("NOT_FOUND");
  });
});

describe("listBookings", () => {
  it("ordena por fecha y hora de inicio (sin hora primero)", async () => {
    const { deps, ana } = setupCartera();
    const late = await createBooking(deps, ana, TRIP_ID, bookingInput({ startTime: "18:00" }));
    const noTime = await createBooking(deps, ana, TRIP_ID, bookingInput({ startTime: null }));
    const first = await createBooking(
      deps,
      ana,
      TRIP_ID,
      bookingInput({ startDate: "2027-03-09" }),
    );
    expect((await listBookings(deps, ana, TRIP_ID)).map((b) => b.id)).toEqual([
      first.id,
      noTime.id,
      late.id,
    ]);
  });
});
