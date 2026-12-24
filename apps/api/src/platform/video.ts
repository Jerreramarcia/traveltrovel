/**
 * Cajas de MP4 y MOV: marca (`ftyp`), duración (`mvhd`) y quitar lo que el usuario deja dentro
 * (`udta`, `meta` y `uuid`: ubicación `©xyz`, `com.apple.quicktime.location.ISO6709`, XMP con GPS, nombres, etc.).
 */

export type VideoContentType = "video/mp4" | "video/quicktime";

const MP4_BRANDS: readonly string[] = ["isom", "iso2", "mp41", "mp42", "avc1", "M4V "];
const QUICKTIME_BRAND = "qt  ";

/** Cajas que se recorren dentro de `moov` buscando `udta` y `meta`. */
const CONTAINERS: ReadonlySet<string> = new Set([
  "moov",
  "trak",
  "mdia",
  "minf",
  "stbl",
  "dinf",
  "edts",
  "mvex",
]);
/** Se cambian a `free` (no se recorren: su contenido deja de tener sentido). */
const METADATA: ReadonlySet<string> = new Set(["udta", "meta", "uuid"]);

const MAX_DEPTH = 16;
const MAX_BOX_SIZE = 2 ** 53 - 1;

type Box = { type: string; start: number; header: number; end: number };

const byteAt = (bytes: Uint8Array, at: number) => bytes[at] ?? 0;

const typeAt = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(
    byteAt(bytes, at),
    byteAt(bytes, at + 1),
    byteAt(bytes, at + 2),
    byteAt(bytes, at + 3),
  );

const u32At = (bytes: Uint8Array, at: number) =>
  ((byteAt(bytes, at) << 24) |
    (byteAt(bytes, at + 1) << 16) |
    (byteAt(bytes, at + 2) << 8) |
    byteAt(bytes, at + 3)) >>>
  0;

const u64At = (bytes: Uint8Array, at: number) => u32At(bytes, at) * 2 ** 32 + u32At(bytes, at + 4);

/** La caja que empieza en `pos`, o `null` si su cabecera o su tamaño no caben en `limit`. */
function readBox(bytes: Uint8Array, pos: number, limit: number): Box | null {
  if (pos + 8 > limit) return null;
  const size32 = u32At(bytes, pos);
  const type = typeAt(bytes, pos + 4);
  let header = 8;
  let size = size32;
  if (size32 === 1) {
    if (pos + 16 > limit) return null;
    header = 16;
    size = u64At(bytes, pos + 8);
  } else if (size32 === 0) {
    size = limit - pos;
  }
  if (size < header || size > MAX_BOX_SIZE || pos + size > limit) return null;
  return { type, start: pos, header, end: pos + size };
}

type Scan = {
  contentType: VideoContentType;
  durationSeconds: number;
  /** Cajas `udta`, `meta` y `uuid` a neutralizar. */
  metadata: Box[];
};

/** Marca de `ftyp` por los primeros bytes: el tipo del fichero, sin recorrer nada más. */
export function detectVideoType(bytes: Uint8Array): VideoContentType | null {
  if (bytes.length < 12 || typeAt(bytes, 4) !== "ftyp") return null;
  const brand = typeAt(bytes, 8);
  if (brand === QUICKTIME_BRAND) return "video/quicktime";
  return MP4_BRANDS.includes(brand) ? "video/mp4" : null;
}

function mvhdDuration(bytes: Uint8Array, box: Box): number | null {
  const body = box.start + box.header;
  const version = bytes[body];
  if (version === 0) {
    if (body + 20 > box.end) return null;
    const timescale = u32At(bytes, body + 12);
    return timescale === 0 ? null : u32At(bytes, body + 16) / timescale;
  }
  if (version === 1) {
    if (body + 32 > box.end) return null;
    const timescale = u32At(bytes, body + 20);
    return timescale === 0 ? null : u64At(bytes, body + 24) / timescale;
  }
  return null;
}

/** Recorre un contenedor: junta `udta` y `meta`, entra en los contenedores y lee `mvhd`. */
function scanContainer(
  bytes: Uint8Array,
  from: number,
  to: number,
  depth: number,
  out: { metadata: Box[]; duration: number | null },
): boolean {
  if (depth > MAX_DEPTH) return false;
  let pos = from;
  while (to - pos >= 8) {
    const box = readBox(bytes, pos, to);
    if (!box) return false;
    if (METADATA.has(box.type)) out.metadata.push(box);
    else if (CONTAINERS.has(box.type)) {
      if (!scanContainer(bytes, box.start + box.header, box.end, depth + 1, out)) return false;
    } else if (box.type === "mvhd" && depth === 1) {
      out.duration = mvhdDuration(bytes, box);
      if (out.duration === null) return false;
    }
    pos = box.end;
  }
  return true;
}

/** `null` si no es un MP4 o MOV que se pueda recorrer entero hasta su `mvhd`. */
function scan(bytes: Uint8Array): Scan | null {
  const contentType = detectVideoType(bytes);
  if (!contentType) return null;
  const out: { metadata: Box[]; duration: number | null } = { metadata: [], duration: null };
  let moov = false;
  let pos = 0;
  while (bytes.length - pos >= 8) {
    const box = readBox(bytes, pos, bytes.length);
    if (!box) return null;
    if (box.type === "moov") {
      moov = true;
      // `depth` 1: las hijas de `moov` (donde vive `mvhd`).
      if (!scanContainer(bytes, box.start + box.header, box.end, 1, out)) return null;
    } else if (METADATA.has(box.type)) out.metadata.push(box);
    pos = box.end;
  }
  if (!moov || out.duration === null) return null;
  return { contentType, durationSeconds: out.duration, metadata: out.metadata };
}

/** Tipo y duración (de `mvhd`) de un MP4 o MOV; `null` si no es uno legible. */
export function inspectVideo(
  bytes: Uint8Array,
): { contentType: VideoContentType; durationSeconds: number } | null {
  const found = scan(bytes);
  return found && { contentType: found.contentType, durationSeconds: found.durationSeconds };
}

/**
 * Cambia EN SITIO toda caja `udta`, `meta` y `uuid` (esta guarda XMP con GPS; dentro de `moov`, a cualquier profundidad, y la de
 * primer nivel) a `free` con el contenido a ceros, y devuelve los mismos bytes: misma longitud y
 * sin copia (un vídeo de 50 MB no se duplica en memoria), así que los desplazamientos de `stco` y
 * `co64` siguen valiendo. Lanza si el fichero no se puede recorrer (sin tocarlo).
 */
export function stripVideoMetadata(bytes: Uint8Array): Uint8Array {
  const found = scan(bytes);
  if (!found) throw new Error("No es un MP4 o MOV legible");
  for (const box of found.metadata) {
    bytes.set([0x66, 0x72, 0x65, 0x65], box.start + 4);
    bytes.fill(0, box.start + box.header, box.end);
  }
  return bytes;
}
