import { describe, expect, it } from "vitest";
import { bookingInput, PDF, PNG, setupCartera, TRIP_ID } from "../testing/use-case-setup.js";
import { deleteBookingFile, getBookingFile, uploadBookingFile } from "./booking-files.js";
import { createBooking, deleteBooking } from "./booking-use-cases.js";

const code = (e: unknown) => (e as { code?: string }).code;

async function rejects(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (error) {
    return error;
  }
  throw new Error("se esperaba un error");
}

const bytesOf = async (body: ReadableStream) =>
  new Uint8Array(await new Response(body).arrayBuffer());

describe("uploadBookingFile", () => {
  it("guarda el fichero bajo trips/<viaje>/bookings/<reserva>/<id> y lo añade a la reserva", async () => {
    const { deps, ana, storage } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    const after = await uploadBookingFile(deps, ana, TRIP_ID, b.id, {
      bytes: PDF,
      contentType: "application/pdf",
    });
    expect(after.files).toHaveLength(1);
    const file = after.files[0];
    expect(file).toMatchObject({ contentType: "application/pdf", size: 8, position: 0 });
    expect(storage.keys()).toEqual([`trips/${TRIP_ID}/bookings/${b.id}/${file?.id ?? ""}`]);

    const got = await getBookingFile(deps, ana, TRIP_ID, b.id, file?.id ?? "");
    expect(got.contentType).toBe("application/pdf");
    expect(await bytesOf(got.body)).toEqual(new Uint8Array(PDF));
  });

  it("el sexto fichero da 422 TOO_MANY_FILES y no se guarda nada", async () => {
    const { deps, ana, storage } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    for (let i = 0; i < 5; i += 1) {
      await uploadBookingFile(deps, ana, TRIP_ID, b.id, { bytes: PNG, contentType: "image/png" });
    }
    const error = await rejects(
      uploadBookingFile(deps, ana, TRIP_ID, b.id, { bytes: PNG, contentType: "image/png" }),
    );
    expect(code(error)).toBe("TOO_MANY_FILES");
    expect((error as { status: number }).status).toBe(422);
    expect(storage.keys()).toHaveLength(5);
  });

  it("mismo id y mismos bytes dos veces: un solo fichero", async () => {
    const { deps, ana } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    const id = "01900000-0000-7000-8000-0000000000f1";
    const upload = { id, bytes: PDF, contentType: "application/pdf" as const };
    const first = await uploadBookingFile(deps, ana, TRIP_ID, b.id, upload);
    const again = await uploadBookingFile(deps, ana, TRIP_ID, b.id, upload);
    expect(again).toEqual(first);
    expect(again.files.map((f) => f.id)).toEqual([id]);
    const other = await rejects(
      uploadBookingFile(deps, ana, TRIP_ID, b.id, { id, bytes: PNG, contentType: "image/png" }),
    );
    expect(code(other)).toBe("ID_CONFLICT");
  });

  it("spender no sube a una del grupo (403); a una privada de otra persona, 404", async () => {
    const { deps, ana, tom, sol } = setupCartera();
    const group = await createBooking(deps, ana, TRIP_ID, bookingInput());
    const priv = await createBooking(deps, tom, TRIP_ID, bookingInput({ visibility: "private" }));
    const upload = { bytes: PDF, contentType: "application/pdf" as const };
    expect(code(await rejects(uploadBookingFile(deps, sol, TRIP_ID, group.id, upload)))).toBe(
      "FORBIDDEN",
    );
    expect(code(await rejects(uploadBookingFile(deps, ana, TRIP_ID, priv.id, upload)))).toBe(
      "NOT_FOUND",
    );
  });

  it("si la base falla, el fichero ya subido se borra de FileStorage", async () => {
    const { deps, ana, storage, repo } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    repo.insertFile = () => Promise.reject(new Error("base caída"));
    await rejects(
      uploadBookingFile(deps, ana, TRIP_ID, b.id, { bytes: PDF, contentType: "application/pdf" }),
    );
    expect(storage.keys()).toEqual([]);
  });
});

describe("ficheros de una reserva privada de otra persona", () => {
  it("descargar y borrar dan 404, también para el organizador", async () => {
    const { deps, ana, tom } = setupCartera();
    const priv = await createBooking(deps, tom, TRIP_ID, bookingInput({ visibility: "private" }));
    const withFile = await uploadBookingFile(deps, tom, TRIP_ID, priv.id, {
      bytes: PDF,
      contentType: "application/pdf",
    });
    const fileId = withFile.files[0]?.id ?? "";
    expect(code(await rejects(getBookingFile(deps, ana, TRIP_ID, priv.id, fileId)))).toBe(
      "NOT_FOUND",
    );
    expect(code(await rejects(deleteBookingFile(deps, ana, TRIP_ID, priv.id, fileId)))).toBe(
      "NOT_FOUND",
    );
  });
});

describe("borrar ficheros", () => {
  it("borrar un fichero lo quita de la reserva y de FileStorage", async () => {
    const { deps, ana, storage } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    const withFile = await uploadBookingFile(deps, ana, TRIP_ID, b.id, {
      bytes: PDF,
      contentType: "application/pdf",
    });
    const fileId = withFile.files[0]?.id ?? "";
    const after = await deleteBookingFile(deps, ana, TRIP_ID, b.id, fileId);
    expect(after.files).toEqual([]);
    expect(storage.keys()).toEqual([]);
    expect(code(await rejects(getBookingFile(deps, ana, TRIP_ID, b.id, fileId)))).toBe("NOT_FOUND");
  });

  it("borrar la reserva borra sus ficheros de FileStorage", async () => {
    const { deps, ana, storage } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    const other = await createBooking(deps, ana, TRIP_ID, bookingInput({ title: "Hotel" }));
    for (const id of [b.id, b.id, other.id]) {
      await uploadBookingFile(deps, ana, TRIP_ID, id, {
        bytes: PDF,
        contentType: "application/pdf",
      });
    }
    await deleteBooking(deps, ana, TRIP_ID, b.id);
    expect(storage.keys()).toHaveLength(1);
    expect(storage.keys()[0]).toContain(`/bookings/${other.id}/`);
  });

  it("un fichero de otra reserva da 404", async () => {
    const { deps, ana } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    const other = await createBooking(deps, ana, TRIP_ID, bookingInput({ title: "Hotel" }));
    const withFile = await uploadBookingFile(deps, ana, TRIP_ID, b.id, {
      bytes: PDF,
      contentType: "application/pdf",
    });
    const fileId = withFile.files[0]?.id ?? "";
    expect(code(await rejects(getBookingFile(deps, ana, TRIP_ID, other.id, fileId)))).toBe(
      "NOT_FOUND",
    );
  });
});
