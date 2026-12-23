import { DomainError } from "@app/shared";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";

export type UploadType = "image/jpeg" | "image/png" | "application/pdf";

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
  return null;
}

const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"

/**
 * Lo que dicen los segmentos de un JPEG antes de la imagen: `none` sin Exif, `exif` con un APP1
 * que empieza por `Exif\0\0` (la firma tiene que caber en el segmento), y `unreadable` si no se
 * pueden recorrer (no es JPEG, un marcador sin 0xFF o un segmento con longitud menor que 2). Una
 * foto `unreadable` se trata como si tuviera metadatos: lo que no se puede leer no se acepta.
 */
export type JpegMetadata = "none" | "exif" | "unreadable";

/** Recorre los segmentos hasta `SOS` (empiezan los datos de la imagen). */
export function inspectJpegMetadata(bytes: Uint8Array): JpegMetadata {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return "unreadable";
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) return "unreadable";
    const marker = bytes[i + 1] as number;
    if (marker === 0xff) {
      i += 1; // relleno
      continue;
    }
    if (marker === 0xda) return "none"; // SOS
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2; // marcadores sin longitud
      continue;
    }
    const length = ((bytes[i + 2] as number) << 8) | (bytes[i + 3] as number);
    if (length < 2) return "unreadable";
    if (marker === 0xe1 && length >= 2 + EXIF_HEADER.length) {
      const start = i + 4;
      if (EXIF_HEADER.every((b, k) => bytes[start + k] === b)) return "exif";
    }
    i += 2 + length;
  }
  return "none";
}

/** `true` solo si hay un APP1 `Exif` legible; para decidir si se acepta, `inspectJpegMetadata`. */
export function jpegHasExif(bytes: Uint8Array): boolean {
  return inspectJpegMetadata(bytes) === "exif";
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
export async function readUpload(
  c: Context,
  options: {
    field: string;
    maxBytes: number;
    types: readonly UploadType[];
    bodyMaxBytes?: number;
  },
): Promise<{ bytes: ArrayBuffer; contentType: UploadType }> {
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
  if (!contentType || !options.types.includes(contentType)) {
    throw new DomainError("UNSUPPORTED_FILE_TYPE", "Tipo de fichero no admitido", 415);
  }
  return { bytes, contentType };
}
