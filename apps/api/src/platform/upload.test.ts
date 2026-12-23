import { DomainError } from "@app/shared";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  detectFileType,
  inspectJpegMetadata,
  jpegHasExif,
  readUpload,
  uploadBodyLimit,
} from "./upload.js";
import { onError } from "./errors.js";

const JPEG_PLAIN = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02, 0x11];
// SOI, APP1 con "Exif\0\0" (longitud 8 = 2 + 6), SOS.
const JPEG_EXIF = [
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02,
];
// SOI, APP1 con XMP (no Exif), SOS.
const JPEG_XMP = [
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x68, 0x74, 0x74, 0x70, 0x3a, 0x2f, 0xff, 0xda, 0x00, 0x02,
];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];

describe("detectFileType", () => {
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

describe("jpegHasExif", () => {
  it("true con APP1 Exif", () => {
    expect(jpegHasExif(new Uint8Array(JPEG_EXIF))).toBe(true);
  });
  it("false sin Exif, con APP1 de otro tipo o sin segmentos", () => {
    expect(jpegHasExif(new Uint8Array(JPEG_PLAIN))).toBe(false);
    expect(jpegHasExif(new Uint8Array(JPEG_XMP))).toBe(false);
    expect(jpegHasExif(new Uint8Array([0xff, 0xd8, 0xff, 0xda]))).toBe(false);
  });
  it("no se sale de los bytes con un segmento truncado", () => {
    expect(jpegHasExif(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]))).toBe(false);
    expect(jpegHasExif(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(false);
  });
  it("false si no es JPEG", () => {
    expect(jpegHasExif(new Uint8Array(PNG))).toBe(false);
  });
});

describe("inspectJpegMetadata", () => {
  it("none sin Exif, exif con APP1 Exif", () => {
    expect(inspectJpegMetadata(new Uint8Array(JPEG_PLAIN))).toBe("none");
    expect(inspectJpegMetadata(new Uint8Array(JPEG_XMP))).toBe("none");
    expect(inspectJpegMetadata(new Uint8Array(JPEG_EXIF))).toBe("exif");
  });
  it("unreadable si un marcador no empieza por 0xFF", () => {
    // SOI, APP0 de longitud 4 y luego un byte que no es 0xFF donde va el siguiente marcador.
    const bytes = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0x12, 0xe1, 0x00, 0x08];
    expect(inspectJpegMetadata(new Uint8Array([...bytes, ...JPEG_EXIF.slice(6)]))).toBe(
      "unreadable",
    );
    expect(jpegHasExif(new Uint8Array(bytes))).toBe(false);
  });
  it("unreadable si un segmento declara una longitud menor que 2", () => {
    const bytes = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01, 0xff, 0xe1, 0x00, 0x08];
    expect(inspectJpegMetadata(new Uint8Array([...bytes, ...JPEG_EXIF.slice(6)]))).toBe(
      "unreadable",
    );
  });
  it("Exif solo cuenta dentro de la longitud del APP1", () => {
    // APP1 de longitud 4: solo "Ex" es suyo; "if\0\0" queda fuera, donde va el siguiente marcador.
    const bytes = [0xff, 0xd8, 0xff, 0xe1, 0x00, 0x04, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
    expect(jpegHasExif(new Uint8Array(bytes))).toBe(false);
    expect(inspectJpegMetadata(new Uint8Array(bytes))).toBe("unreadable");
  });
  it("unreadable si no es JPEG", () => {
    expect(inspectJpegMetadata(new Uint8Array(PNG))).toBe("unreadable");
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
