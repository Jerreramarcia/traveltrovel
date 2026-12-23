// Segmentos de un JPEG antes de la imagen. El servidor los comprueba al recibir una foto y la app
// los quita y comprueba antes de subirla: los dos usan este mismo recorrido.

/**
 * Lo que dicen los segmentos de un JPEG antes de la imagen: `none` sin metadatos, `exif` con un
 * APP1 que empieza por `Exif\0`, `xmp` con cualquier otro APP1 (XMP, también el extendido),
 * `iptc` con un APP13 (Photoshop/IPTC), y `unreadable` si no se pueden recorrer (no es JPEG, un
 * marcador sin 0xFF, un segmento con longitud menor que 2 o que se sale de los bytes, o no hay
 * `SOS`). Una foto `unreadable` se trata como si tuviera metadatos: lo que no se puede leer no se
 * acepta. Si hay varios, el primero.
 */
export type JpegMetadata = "none" | "exif" | "xmp" | "iptc" | "unreadable";

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP13 = 0xed;
const APP15 = 0xef;
const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00]; // "Exif\0"

/** Un segmento con longitud: `start` en su 0xFF, `end` justo detrás. */
type Segment = { marker: number; start: number; end: number };

/**
 * Los segmentos hasta `SOS` (empiezan los datos de la imagen) y dónde empieza `SOS`; `null` si no
 * se pueden recorrer. Los marcadores sin longitud (`TEM`, `RST0`–`RST7`) y el relleno (0xFF) no
 * entran en la lista.
 */
function readSegments(bytes: Uint8Array): { segments: Segment[]; sos: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const segments: Segment[] = [];
  let i = 2;
  while (i + 1 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1] as number;
    if (marker === 0xff) {
      i += 1; // relleno
      continue;
    }
    if (marker === SOS) return { segments, sos: i };
    if (marker === SOI || marker === EOI) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2; // marcadores sin longitud
      continue;
    }
    if (i + 4 > bytes.length) return null;
    const length = ((bytes[i + 2] as number) << 8) | (bytes[i + 3] as number);
    const end = i + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    segments.push({ marker, start: i, end });
    i = end;
  }
  return null;
}

function startsWith(bytes: Uint8Array, segment: Segment, prefix: readonly number[]): boolean {
  const from = segment.start + 4;
  if (from + prefix.length > segment.end) return false;
  return prefix.every((b, k) => bytes[from + k] === b);
}

function kindOf(bytes: Uint8Array, segment: Segment): JpegMetadata {
  if (segment.marker === APP1) return startsWith(bytes, segment, EXIF_HEADER) ? "exif" : "xmp";
  if (segment.marker === APP13) return "iptc";
  return "none";
}

/** Recorre los segmentos hasta `SOS` y dice qué metadatos llevan (ver `JpegMetadata`). */
export function inspectJpegMetadata(bytes: Uint8Array): JpegMetadata {
  const read = readSegments(bytes);
  if (!read) return "unreadable";
  for (const segment of read.segments) {
    const kind = kindOf(bytes, segment);
    if (kind !== "none") return kind;
  }
  return "none";
}

/** APP0 (JFIF) y APP2 (perfil de color ICC) se conservan; el resto de APPn, fuera. */
const isStripped = (marker: number) =>
  marker >= APP0 && marker <= APP15 && marker !== APP0 && marker !== APP2;

/**
 * El mismo JPEG sin APP1 (Exif, XMP) ni APP3–APP15 (APP13 IPTC, entre otros): conserva APP0
 * (JFIF), APP2 (ICC), las tablas y la imagen tal cual. No toca los píxeles: la orientación tiene
 * que ir ya en ellos. Lanza `JPEG_UNREADABLE` si no se puede recorrer.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  const read = readSegments(bytes);
  if (!read) throw new Error("JPEG_UNREADABLE");
  const kept = read.segments.filter((segment) => !isStripped(segment.marker));
  const size = 2 + kept.reduce((sum, s) => sum + (s.end - s.start), 0) + (bytes.length - read.sos);
  const out = new Uint8Array(size);
  out[0] = 0xff;
  out[1] = SOI;
  let at = 2;
  for (const segment of kept) {
    out.set(bytes.subarray(segment.start, segment.end), at);
    at += segment.end - segment.start;
  }
  out.set(bytes.subarray(read.sos), at);
  return out;
}
