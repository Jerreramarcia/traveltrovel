import { DomainError } from "@app/shared";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { fakeVideo } from "./testing/video-fixtures.js";
import {
  detectFileType,
  rawBodyLimit,
  readRawUpload,
  readUpload,
  uploadBodyLimit,
} from "./upload.js";
import { onError } from "./errors.js";

const JPEG_PLAIN = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02, 0x11];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];

describe("detectFileType", () => {
  it("reconoce MP4 y MOV por ftyp, no por otras cajas", () => {
    expect(detectFileType(fakeVideo({ brand: "mp42" }))).toBe("video/mp4");
    expect(detectFileType(fakeVideo({ kind: "mov" }))).toBe("video/quicktime");
    expect(detectFileType(fakeVideo({ brand: "zzzz" }))).toBeNull();
  });

  it("reconoce las tres firmas", () => {
    expect(detectFileType(new Uint8Array(JPEG_PLAIN))).toBe("image/jpeg");
    expect(detectFileType(new Uint8Array(PNG))).toBe("image/png");
    expect(detectFileType(new Uint8Array(PDF))).toBe("application/pdf");
  });
  it("da null para un GIF o bytes cortos", () => {
    expect(detectFileType(new Uint8Array(GIF))).toBeNull();
    expect(detectFileType(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(detectFileType(new Uint8Array())).toBeNull();
  });
});

const MAX = 20;

function app(
  limit = MAX,
  types: ("image/jpeg" | "image/png" | "application/pdf")[] = ["image/png"],
) {
  const a = new Hono();
  a.onError(
    onError({
      errorReporter: { capture() {} },
      logger: { info() {}, warn() {}, error() {} },
    } as never),
  );
  a.post("/up", uploadBodyLimit(limit), async (c) => {
    const f = await readUpload(c, { field: "file", maxBytes: limit, types });
    return c.json({ size: f.bytes.byteLength, contentType: f.contentType });
  });
  return a;
}

function form(bytes: number[], field = "file", declared = "image/png") {
  const fd = new FormData();
  fd.append(field, new File([new Uint8Array(bytes)], "f", { type: declared }));
  return fd;
}

const pngOf = (n: number): number[] => [...PNG, ...new Array<number>(n - PNG.length).fill(0)];

async function post(a: Hono, fd: FormData, headers?: Record<string, string>) {
  const res = await a.request("/up", { method: "POST", body: fd, headers });
  return {
    status: res.status,
    body: await res.json<{ error: { code: string }; size?: number }>(),
  };
}

describe("readUpload", () => {
  it("acepta un fichero en el tope y detecta el tipo real", async () => {
    const r = await post(app(), form(pngOf(MAX), "file", "application/octet-stream"));
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ size: MAX, contentType: "image/png" });
  });
  it("1 byte más del tope da FILE_TOO_LARGE 413", async () => {
    // Sin Content-Length útil no hay forma de saltarse la comprobación de bytes reales.
    const r = await post(app(), form(pngOf(MAX + 1)));
    expect(r.status).toBe(413);
    expect(r.body.error.code).toBe("FILE_TOO_LARGE");
  });
  it("tipo declarado png pero bytes de GIF da UNSUPPORTED_FILE_TYPE 415", async () => {
    const r = await post(app(), form(GIF, "file", "image/png"));
    expect(r.status).toBe(415);
    expect(r.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
  });
  it("tipo real fuera de los permitidos da 415", async () => {
    const r = await post(app(MAX, ["image/jpeg"]), form(pngOf(10)));
    expect(r.status).toBe(415);
  });
  it("sin el campo da 400 INVALID_REQUEST", async () => {
    const r = await post(app(), form(pngOf(10), "otro"));
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("INVALID_REQUEST");
  });
  it("Content-Length enorme se rechaza antes de leer", async () => {
    const a = new Hono();
    a.onError(
      onError({
        errorReporter: { capture() {} },
        logger: { info() {}, warn() {}, error() {} },
      } as never),
    );
    let read = false;
    a.post("/up", async (c) => {
      const orig = c.req.raw.formData.bind(c.req.raw);
      c.req.raw.formData = () => {
        read = true;
        return orig();
      };
      await readUpload(c, { field: "file", maxBytes: 10, types: ["image/png"] });
      return c.json({});
    });
    const res = await a.request("/up", {
      method: "POST",
      body: "x",
      headers: { "content-type": "multipart/form-data; boundary=x", "content-length": "100000" },
    });
    expect(res.status).toBe(413);
    expect(read).toBe(false);
  });
});

describe("readUpload con bodyMaxBytes", () => {
  it("con varios ficheros, el tope del cuerpo es bodyMaxBytes y el del campo, maxBytes", async () => {
    const a = new Hono();
    a.post("/up", async (c) => {
      const f = await readUpload(c, {
        field: "file",
        maxBytes: MAX,
        types: ["image/png"],
        bodyMaxBytes: 40_000,
      });
      return c.json({ size: f.bytes.byteLength });
    });
    const fd = form(pngOf(MAX));
    fd.append("otro", new File([new Uint8Array(30_000)], "o"));
    // Con la longitud real del cuerpo, como la manda un cliente.
    const encoded = new Request("http://x/up", { method: "POST", body: fd });
    const body = await encoded.arrayBuffer();
    const res = await a.request("/up", {
      method: "POST",
      body,
      headers: {
        "content-type": encoded.headers.get("content-type") ?? "",
        "content-length": String(body.byteLength),
      },
    });
    expect(res.status).toBe(200);
  });
});

describe("uploadBodyLimit", () => {
  it("corta un cuerpo muy por encima del tope con 413 FILE_TOO_LARGE", async () => {
    const r = await post(app(), form(pngOf(MAX + 20_000)));
    expect(r.status).toBe(413);
    expect(r.body.error.code).toBe("FILE_TOO_LARGE");
  });
});

it("DomainError lleva status 413/415", () => {
  expect(new DomainError("X", "m", 413).status).toBe(413);
  expect(new DomainError("X", "m", 415).status).toBe(415);
});

describe("readRawUpload", () => {
  const run = async (body: Uint8Array<ArrayBuffer>, maxBytes = 1000) => {
    const app = new Hono();
    app.onError((err, c) =>
      err instanceof DomainError ? c.json({ code: err.code }, err.status) : c.json({}, 500),
    );
    app.put("/", rawBodyLimit(maxBytes), async (c) => {
      const got = await readRawUpload(c, { maxBytes, types: ["video/mp4", "video/quicktime"] });
      return c.json({ type: got.contentType, size: got.bytes.byteLength });
    });
    const res = await app.request("/", { method: "PUT", body });
    return { status: res.status, body: await res.json<Record<string, unknown>>() };
  };
  it("lee el cuerpo y da el tipo por ftyp", async () => {
    const mov = fakeVideo({ kind: "mov" }) as Uint8Array<ArrayBuffer>;
    expect(await run(mov)).toEqual({
      status: 200,
      body: { type: "video/quicktime", size: mov.length },
    });
  });
  it("más del tope, 413; otro tipo, 415", async () => {
    const big = fakeVideo({ mdatBytes: 2000 }) as Uint8Array<ArrayBuffer>;
    expect(await run(big)).toEqual({ status: 413, body: { code: "FILE_TOO_LARGE" } });
    expect(await run(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))).toEqual({
      status: 415,
      body: { code: "UNSUPPORTED_FILE_TYPE" },
    });
  });
});
