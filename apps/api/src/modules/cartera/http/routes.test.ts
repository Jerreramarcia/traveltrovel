import {
  BOOKING_FILE_MAX_BYTES,
  BookingListSchema,
  BookingSchema,
  DataExportSchema,
  InvitationSchema,
  TripSchema,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const TRIP = {
  name: "Kioto en grupo",
  destination: {
    name: "Kioto",
    address: "Japón",
    lat: 35.0116,
    lng: 135.7681,
    source: "search",
    ref: null,
  },
  startDate: "2027-03-10",
  endDate: "2027-03-17",
  currency: "EUR",
};
const PDF_HEAD = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0];

const bookingBody = (overrides: Record<string, unknown> = {}) => ({
  kind: "flight",
  title: "Vuelo Madrid → Osaka",
  startDate: "2027-03-10",
  startTime: "10:40",
  endDate: null,
  endTime: null,
  locator: "X7K2PQ",
  notes: null,
  price: { amountMinor: 64000, currency: "EUR" },
  code: { text: "M1DOE/JOHN", format: "pdf417" },
  visibility: "group",
  ...overrides,
});

const pdfOf = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(PDF_HEAD);
  return bytes;
};

async function setup() {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse("2026-12-20T12:00:00Z");
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    ...identidad,
    now: () => identidad.clock.now,
  });

  const call = async (method: string, path: string, token?: string, body?: unknown) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined || body instanceof FormData
          ? {}
          : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined
        ? {}
        : { body: body instanceof FormData ? body : JSON.stringify(body) }),
    });

  async function person(email: string, name: string) {
    await call("POST", "/v1/identidad/registro", undefined, {
      name,
      email,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    await call("POST", "/v1/identidad/verificar", undefined, {
      email,
      code: identidad.auth.readCode(email),
    });
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    return { token: session.value.accessToken };
  }

  const ana = await person("ana@example.test", "Ana");
  const tom = await person("tom@example.test", "Tom");
  const sol = await person("sol@example.test", "Sol");
  const vera = await person("vera@example.test", "Vera");
  const zed = await person("zed@example.test", "Zed");
  const trip = TripSchema.parse(await (await call("POST", "/v1/viajes", ana.token, TRIP)).json());
  const base = `/v1/viajes/${trip.id}`;
  const join = async (who: { token: string }, role: "traveler" | "spender" | "viewer") => {
    const put = await call("PUT", `${base}/invitaciones/enlace`, ana.token, { role });
    const url = InvitationSchema.parse(await put.json()).url;
    const res = await call(
      "POST",
      `/v1/invitaciones/${url.slice(url.lastIndexOf("/") + 1)}/aceptar`,
      who.token,
    );
    expect(res.status).toBe(200);
  };
  await join(tom, "traveler");
  await join(sol, "spender");
  await join(vera, "viewer");

  const addBooking = async (who: { token: string }, overrides: Record<string, unknown> = {}) => {
    const res = await call("POST", `${base}/reservas`, who.token, bookingBody(overrides));
    expect(res.status).toBe(201);
    return BookingSchema.parse(await res.json());
  };
  const upload = async (
    who: { token: string },
    bookingId: string,
    bytes: Uint8Array | number[],
    id?: string,
  ) => {
    const form = new FormData();
    if (id) form.append("id", id);
    form.append(
      "file",
      new File([new Uint8Array(bytes)], "billete.pdf", { type: "application/pdf" }),
    );
    return await call("POST", `${base}/reservas/${bookingId}/ficheros`, who.token, form);
  };
  return {
    call,
    base,
    trip,
    ana,
    tom,
    sol,
    vera,
    zed,
    addBooking,
    upload,
    storage: identidad.fileStorage,
  };
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;

describe("reservas: acceso", () => {
  it("una privada de otra persona: no sale en la lista y todo lo demás da 404, también al organizador", async () => {
    const { call, base, ana, tom, addBooking, upload } = await setup();
    const priv = await addBooking(tom, { visibility: "private" });
    const up = await upload(tom, priv.id, pdfOf(100));
    expect(up.status).toBe(201);
    const fileId = BookingSchema.parse(await up.json()).files[0]?.id ?? "";
    const group = await addBooking(tom, { title: "Hotel" });

    const list = BookingListSchema.parse(
      await (await call("GET", `${base}/reservas`, ana.token)).json(),
    );
    expect(list.bookings.map((b) => b.id)).toEqual([group.id]);

    const path = `${base}/reservas/${priv.id}`;
    const attempts = [
      await call("GET", path, ana.token),
      await call("PUT", path, ana.token, bookingBody({ visibility: "private" })),
      await call("DELETE", path, ana.token),
      await call("GET", `${path}/ficheros/${fileId}`, ana.token),
      await call("DELETE", `${path}/ficheros/${fileId}`, ana.token),
      await upload(ana, priv.id, pdfOf(10)),
    ];
    for (const res of attempts) {
      expect(res.status).toBe(404);
      expect(await errorCode(res)).toBe("NOT_FOUND");
    }
    expect((await call("GET", path, tom.token)).status).toBe(200);
  });

  it("viewer y spender crean una privada (201) pero no una del grupo (403)", async () => {
    const { call, base, sol, vera } = await setup();
    for (const who of [sol, vera]) {
      const priv = await call(
        "POST",
        `${base}/reservas`,
        who.token,
        bookingBody({ visibility: "private" }),
      );
      expect(priv.status).toBe(201);
      const group = await call("POST", `${base}/reservas`, who.token, bookingBody());
      expect(group.status).toBe(403);
      expect(await errorCode(group)).toBe("FORBIDDEN");
    }
  });

  it("traveler edita una del grupo de otra persona", async () => {
    const { call, base, ana, tom, addBooking } = await setup();
    const b = await addBooking(ana);
    const res = await call(
      "PUT",
      `${base}/reservas/${b.id}`,
      tom.token,
      bookingBody({ title: "Nuevo" }),
    );
    expect(res.status).toBe(200);
    expect(BookingSchema.parse(await res.json())).toMatchObject({
      title: "Nuevo",
      createdBy: { name: "Ana" },
      mine: false,
    });
  });

  it("quien no es del viaje recibe 404", async () => {
    const { call, base, zed } = await setup();
    const res = await call("GET", `${base}/reservas`, zed.token);
    expect(res.status).toBe(404);
  });

  it("mismo id y contenido dos veces: una sola reserva y el mismo 201", async () => {
    const { call, base, ana } = await setup();
    const id = "01900000-0000-7000-8000-000000000001";
    const first = await call("POST", `${base}/reservas`, ana.token, bookingBody({ id }));
    const again = await call("POST", `${base}/reservas`, ana.token, bookingBody({ id }));
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(await again.json()).toEqual(await first.json());
    const list = BookingListSchema.parse(
      await (await call("GET", `${base}/reservas`, ana.token)).json(),
    );
    expect(list.bookings).toHaveLength(1);
    const conflict = await call(
      "POST",
      `${base}/reservas`,
      ana.token,
      bookingBody({ id, title: "Otro" }),
    );
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({
      error: { code: "ID_CONFLICT", message: "Ese id ya está en uso" },
    });
  });
});

describe("reservas: ficheros", () => {
  it("subir y descargar devuelve los mismos bytes con Content-Type, ETag, Cache-Control y nosniff", async () => {
    const { call, base, ana, tom, addBooking, upload } = await setup();
    const b = await addBooking(ana);
    const bytes = pdfOf(2048);
    bytes[2047] = 7;
    const res = await upload(ana, b.id, bytes);
    expect(res.status).toBe(201);
    const file = BookingSchema.parse(await res.json()).files[0];
    expect(file).toMatchObject({ contentType: "application/pdf", size: 2048, position: 0 });

    // Lo descarga otra persona del grupo.
    const got = await call("GET", `${base}/reservas/${b.id}/ficheros/${file?.id ?? ""}`, tom.token);
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("application/pdf");
    expect(got.headers.get("etag")).toBe(`"${file?.id ?? ""}"`);
    expect(got.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(got.headers.get("x-content-type-options")).toBe("nosniff");
    expect(got.headers.get("content-disposition")).toBe("inline");
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes);
  });

  it("un PDF de 10 MB + 1 byte da 413 FILE_TOO_LARGE", async () => {
    const { base, ana, addBooking, upload, storage } = await setup();
    const b = await addBooking(ana);
    const res = await upload(ana, b.id, pdfOf(BOOKING_FILE_MAX_BYTES + 1));
    expect(res.status).toBe(413);
    expect(await errorCode(res)).toBe("FILE_TOO_LARGE");
    expect(storage.keys()).toEqual([]);
    expect(base).toBeTruthy();
  });

  it("un GIF da 415 UNSUPPORTED_FILE_TYPE", async () => {
    const { ana, addBooking, upload, storage } = await setup();
    const b = await addBooking(ana);
    const res = await upload(ana, b.id, GIF);
    expect(res.status).toBe(415);
    expect(await errorCode(res)).toBe("UNSUPPORTED_FILE_TYPE");
    expect(storage.keys()).toEqual([]);
  });

  it("sin permiso, 404 o 403 antes que 415: el fichero se lee después de autorizar", async () => {
    const { ana, sol, zed, addBooking, upload } = await setup();
    const b = await addBooking(ana);
    expect((await upload(zed, b.id, GIF)).status).toBe(404);
    expect((await upload(sol, b.id, GIF)).status).toBe(403);
  });

  it("el sexto fichero da 422 TOO_MANY_FILES", async () => {
    const { ana, addBooking, upload } = await setup();
    const b = await addBooking(ana);
    for (let i = 0; i < 5; i += 1) expect((await upload(ana, b.id, pdfOf(20))).status).toBe(201);
    const res = await upload(ana, b.id, pdfOf(20));
    expect(res.status).toBe(422);
    expect(await errorCode(res)).toBe("TOO_MANY_FILES");
  });

  it("borrar la reserva borra sus ficheros; borrar el viaje borra el prefijo", async () => {
    const { call, base, trip, ana, addBooking, upload, storage } = await setup();
    const a = await addBooking(ana);
    const b = await addBooking(ana, { title: "Hotel" });
    await upload(ana, a.id, pdfOf(20));
    await upload(ana, b.id, pdfOf(20));
    expect((await call("DELETE", `${base}/reservas/${a.id}`, ana.token)).status).toBe(204);
    expect(storage.keys()).toHaveLength(1);
    expect(storage.keys()[0]).toContain(`/bookings/${b.id}/`);
    expect((await call("DELETE", base, ana.token)).status).toBe(204);
    expect(storage.keys().filter((k) => k.startsWith(`trips/${trip.id}/`))).toEqual([]);
  });

  it("borrar un fichero lo quita de la reserva y de FileStorage", async () => {
    const { call, base, ana, addBooking, upload, storage } = await setup();
    const b = await addBooking(ana);
    const fileId = BookingSchema.parse(await (await upload(ana, b.id, pdfOf(20))).json()).files[0]
      ?.id;
    const res = await call(
      "DELETE",
      `${base}/reservas/${b.id}/ficheros/${fileId ?? ""}`,
      ana.token,
    );
    expect(res.status).toBe(204);
    expect(storage.keys()).toEqual([]);
    const after = BookingSchema.parse(
      await (await call("GET", `${base}/reservas/${b.id}`, ana.token)).json(),
    );
    expect(after.files).toEqual([]);
  });
});

describe("reservas: eventos y exportación", () => {
  it("salir del viaje borra las privadas de quien sale y deja las del grupo", async () => {
    const { call, base, ana, tom, addBooking, upload, storage } = await setup();
    const priv = await addBooking(tom, { visibility: "private" });
    await upload(tom, priv.id, pdfOf(20));
    const group = await addBooking(tom, { title: "Hotel" });
    expect((await call("POST", `${base}/salir`, tom.token, {})).status).toBe(204);
    expect(storage.keys()).toEqual([]);
    const list = BookingListSchema.parse(
      await (await call("GET", `${base}/reservas`, ana.token)).json(),
    );
    expect(list.bookings.map((b) => b.id)).toEqual([group.id]);
  });

  it("la descarga de datos trae las reservas que creó la persona, sin ficheros", async () => {
    const { call, ana, addBooking } = await setup();
    const b = await addBooking(ana, { visibility: "private" });
    const res = await call("GET", "/v1/perfil/yo/datos", ana.token);
    expect(res.status).toBe(200);
    const data = DataExportSchema.parse(await res.json());
    expect(data.cartera?.bookings).toHaveLength(1);
    expect(data.cartera?.bookings[0]).toMatchObject({ id: b.id, title: b.title });
    expect(data.cartera?.bookings[0]).not.toHaveProperty("files");
  });
});
