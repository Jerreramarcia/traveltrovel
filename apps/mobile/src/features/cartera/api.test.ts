import { getApiClient, getUploadClient } from "../../lib/api";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { createBooking, deleteBookingFile, uploadBookingFile } from "./api";
import { bookingFixture, FLIGHT_ID, IMAGE_FILE_ID, TRIP_ID } from "./testing";

jest.mock("../../lib/api");

// Cualquier función que lea los bytes del fichero.
const readsBytes: unknown = expect.any(Function);

const files = `/v1/viajes/${TRIP_ID}/reservas/${FLIGHT_ID}/ficheros`;

let append: jest.SpyInstance<void, [string, unknown]>;

beforeEach(() => {
  jest.clearAllMocks();
  // El `FormData` de Node convierte en texto las partes que no son `Blob`: se mira `append`.
  append = jest.spyOn(FormData.prototype, "append");
});

afterEach(() => {
  append.mockRestore();
});

describe("booking files", () => {
  it("uploads through the uploads client (its own, longer timeout), not the ordinary one", async () => {
    const calls = installFakeApi({ [`POST ${files}`]: () => reply(201, {}) });
    await uploadBookingFile(TRIP_ID, FLIGHT_ID, IMAGE_FILE_ID, {
      uri: "file:///billete.pdf",
      name: "billete.pdf",
      type: "application/pdf",
    });
    expect(calls.map((call) => call.key)).toEqual([`POST ${files}`]);
    // La parte que entiende el `fetch` de Expo: sin `uri`, con su nombre y su tipo.
    const part = append.mock.calls.find(([key]) => key === "file")?.[1];
    expect(part).toEqual({
      name: "billete.pdf",
      type: "application/pdf",
      bytes: readsBytes,
    });
    expect(getUploadClient).toHaveBeenCalledTimes(1);
    expect(getApiClient).not.toHaveBeenCalled();
  });

  it("deleting a file is an ordinary request", async () => {
    installFakeApi({ [`DELETE ${files}/${IMAGE_FILE_ID}`]: () => reply(204) });
    await deleteBookingFile(TRIP_ID, FLIGHT_ID, IMAGE_FILE_ID);
    expect(getApiClient).toHaveBeenCalledTimes(1);
    expect(getUploadClient).not.toHaveBeenCalled();
  });
});

const list = `/v1/viajes/${TRIP_ID}/reservas`;
const input = (() => {
  const { id, kind, title, startDate, startTime, endDate, endTime } = bookingFixture();
  const { locator, notes, price, code, visibility } = bookingFixture();
  return {
    id,
    kind,
    title,
    startDate,
    startTime,
    endDate,
    endTime,
    locator,
    notes,
    price,
    code,
    visibility,
  };
})();
const pdf = { uri: "file:///billete.pdf", name: "billete.pdf", type: "application/pdf" } as const;

describe("409 ID_CONFLICT al reintentar", () => {
  it("una reserva que ya está en el servidor con lo mismo se da por hecha", async () => {
    const stored = bookingFixture();
    installFakeApi({
      [`POST ${list}`]: () => apiError(409, "ID_CONFLICT"),
      [`GET ${list}/${FLIGHT_ID}`]: () => reply(200, stored),
    });
    expect(await createBooking(TRIP_ID, input)).toEqual({ ok: true, data: stored });
  });

  it("una reserva con otro contenido sigue siendo el error", async () => {
    installFakeApi({
      [`POST ${list}`]: () => apiError(409, "ID_CONFLICT"),
      [`GET ${list}/${FLIGHT_ID}`]: () => reply(200, bookingFixture({ title: "Otra cosa" })),
    });
    expect(await createBooking(TRIP_ID, input)).toEqual({
      ok: false,
      status: 409,
      code: "ID_CONFLICT",
    });
  });

  it("si no se puede comprobar (la reserva no se ve), sigue siendo el error", async () => {
    installFakeApi({ [`POST ${list}`]: () => apiError(409, "ID_CONFLICT") });
    expect(await createBooking(TRIP_ID, input)).toMatchObject({ ok: false, status: 409 });
  });

  it("un fichero que ya está en la reserva con su tipo se da por hecho", async () => {
    const stored = bookingFixture({
      files: [{ id: IMAGE_FILE_ID, contentType: "application/pdf", size: 10, position: 0 }],
    });
    installFakeApi({
      [`POST ${list}/${FLIGHT_ID}/ficheros`]: () => apiError(409, "ID_CONFLICT"),
      [`GET ${list}/${FLIGHT_ID}`]: () => reply(200, stored),
    });
    expect(await uploadBookingFile(TRIP_ID, FLIGHT_ID, IMAGE_FILE_ID, pdf)).toEqual({
      ok: true,
      data: stored,
    });
  });

  it("un fichero con otro tipo, o que no está, sigue siendo el error", async () => {
    installFakeApi({
      [`POST ${list}/${FLIGHT_ID}/ficheros`]: () => apiError(409, "ID_CONFLICT"),
      [`GET ${list}/${FLIGHT_ID}`]: () =>
        reply(
          200,
          bookingFixture({
            files: [{ id: IMAGE_FILE_ID, contentType: "image/png", size: 10, position: 0 }],
          }),
        ),
    });
    expect(await uploadBookingFile(TRIP_ID, FLIGHT_ID, IMAGE_FILE_ID, pdf)).toMatchObject({
      ok: false,
      status: 409,
    });
  });
});
