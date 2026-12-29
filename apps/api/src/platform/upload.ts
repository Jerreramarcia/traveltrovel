import { DomainError } from "@app/shared";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { detectVideoType } from "./video.js";

export type UploadType =
  "image/jpeg" | "image/png" | "application/pdf" | "video/mp4" | "video/quicktime";

/** Margen del multipart (cabeceras de las partes y otros campos) sobre el tope del fichero. */
const MULTIPART_OVERHEAD = 16 * 1024;

const tooLarge = () => new DomainError("FILE_TOO_LARGE", "El fichero es demasiado grande", 413);

/** Tipo por la cabecera real del fichero, nunca por el tipo que declara el cliente. */
export function detectFileType(bytes: Uint8Array): UploadType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return "application/pdf";
  }
  return detectVideoType(bytes);
}

/**
 * `bodyLimit` de Hono para una ruta de subida: corta el cuerpo antes de leerlo. Va como
 * middleware de la ruta, delante del handler que llama a `readUpload`, con el mismo tope.
 */
export function uploadBodyLimit(maxBytes: number): MiddlewareHandler {
  return bodyLimit({
    maxSize: maxBytes + MULTIPART_OVERHEAD,
    onError: () => {
      throw tooLarge();
    },
  });
}

/**
 * Lee el campo `field` de un `multipart/form-data`: tope de tamaño (cabecera y bytes reales) y
 * tipo por magic bytes. Lanza `FILE_TOO_LARGE` (413) o `UNSUPPORTED_FILE_TYPE` (415).
 * `bodyMaxBytes` (por defecto `maxBytes`): el tope de todos los ficheros del formulario juntos,
 * cuando lleva más de uno; el mismo que se pasa a `uploadBodyLimit`.
 */
export async function readUpload<T extends UploadType>(
  c: Context,
  options: {
    field: string;
    maxBytes: number;
    types: readonly T[];
    bodyMaxBytes?: number;
  },
): Promise<{ bytes: ArrayBuffer; contentType: T }> {
  const declared = Number(c.req.header("content-length"));
  const bodyMax = options.bodyMaxBytes ?? options.maxBytes;
  if (Number.isFinite(declared) && declared > bodyMax + MULTIPART_OVERHEAD) {
    throw tooLarge();
  }
  let form: FormData;
  try {
    // Por `c.req`: si el validador de la ruta ya leyó el formulario, se reutiliza.
    form = await c.req.formData();
  } catch {
    throw new DomainError("INVALID_REQUEST", "Petición no válida", 400);
  }
  const part = form.get(options.field);
  if (!(part instanceof File)) {
    throw new DomainError("INVALID_REQUEST", "Petición no válida", 400);
  }
  if (part.size > options.maxBytes) throw tooLarge();
  const bytes = await part.arrayBuffer();
  if (bytes.byteLength > options.maxBytes) throw tooLarge();
  const contentType = detectFileType(new Uint8Array(bytes));
  if (!contentType || !(options.types as readonly UploadType[]).includes(contentType)) {
    throw new DomainError("UNSUPPORTED_FILE_TYPE", "Tipo de fichero no admitido", 415);
  }
  return { bytes, contentType: contentType as T };
}

/** `bodyLimit` para un cuerpo que es el fichero tal cual (sin multipart): el tope exacto. */
export function rawBodyLimit(maxBytes: number): MiddlewareHandler {
  return bodyLimit({
    maxSize: maxBytes,
    onError: () => {
      throw tooLarge();
    },
  });
}

/**
 * Lee el cuerpo entero de la petición como un fichero (una sola copia en memoria): tope de tamaño
 * (cabecera y bytes reales) y tipo por magic bytes. Lanza 413 o 415.
 */
export async function readRawUpload<T extends UploadType>(
  c: Context,
  options: { maxBytes: number; types: readonly T[] },
): Promise<{ bytes: ArrayBuffer; contentType: T }> {
  const declared = Number(c.req.header("content-length"));
  if (Number.isFinite(declared) && declared > options.maxBytes) throw tooLarge();
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength > options.maxBytes) throw tooLarge();
  const contentType = detectFileType(new Uint8Array(bytes));
  if (!contentType || !(options.types as readonly UploadType[]).includes(contentType)) {
    throw new DomainError("UNSUPPORTED_FILE_TYPE", "Tipo de fichero no admitido", 415);
  }
  return { bytes, contentType: contentType as T };
}
