// Solo para tests: MP4 y MOV mínimos construidos a mano (cajas, no vídeo real).

const ascii = (text: string) => Uint8Array.from(text, (ch) => ch.charCodeAt(0) & 0xff);

/** `©xyz` como lo escribe QuickTime: 0xA9 + «xyz». */
const COPYRIGHT_XYZ = new Uint8Array([0xa9, 0x78, 0x79, 0x7a]);

const concat = (parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const u32 = (n: number) =>
  new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);

/** Una caja de tamaño de 32 bits. `type` son 4 bytes (texto de 4 letras o los bytes). */
export function box(type: string | Uint8Array, ...payload: Uint8Array[]): Uint8Array {
  const body = concat(payload);
  const name = typeof type === "string" ? ascii(type) : type;
  return concat([u32(8 + body.length), name, body]);
}

/** Una caja con tamaño de 64 bits (`size = 1`). */
export function box64(type: string, ...payload: Uint8Array[]): Uint8Array {
  const body = concat(payload);
  return concat([u32(1), ascii(type), u32(0), u32(16 + body.length), body]);
}

export type FakeVideoOptions = {
  kind?: "mp4" | "mov";
  /** Marca principal de `ftyp`; por defecto `isom` (mp4) o `qt  ` (mov). */
  brand?: string;
  durationSeconds?: number;
  /** Versión de `mvhd`: 0 (duración de 32 bits) o 1 (de 64). */
  mvhdVersion?: 0 | 1;
  timescale?: number;
  /** Con ubicación: `moov/udta/©xyz` (mp4) o `moov/meta` con la clave ISO6709 (mov). */
  withLocation?: boolean;
  /** Bytes de `mdat`, para llegar a un tamaño. */
  mdatBytes?: number;
  /** `moov` antes de `mdat` (por defecto, detrás). */
  moovFirst?: boolean;
  /** Con XMP (con GPS): una caja `uuid` de primer nivel y otra dentro de `moov`. */
  withXmp?: boolean;
};

export const LOCATION_TEXT = "+40.4168-003.7038/";
/** UUID de las cajas XMP (BE7ACFCB-97A9-42E8-9C71-999491E3AFAC) y su texto con GPS. */
export const XMP_UUID = new Uint8Array([
  0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac,
]);
export const XMP_TEXT = "<x:xmpmeta><exif:GPSLatitude>40,25.0N</exif:GPSLatitude></x:xmpmeta>";

export const LOCATION_KEY = "com.apple.quicktime.location.ISO6709";

function mvhd(version: 0 | 1, timescale: number, duration: number): Uint8Array {
  if (version === 0) {
    return box("mvhd", u32(0), u32(0), u32(0), u32(timescale), u32(duration), new Uint8Array(80));
  }
  return box(
    "mvhd",
    u32(0x01000000),
    u32(0),
    u32(0),
    u32(0),
    u32(0),
    u32(timescale),
    u32(0),
    u32(duration),
    new Uint8Array(80),
  );
}

/** Un fichero con la forma de un MP4 o MOV: `ftyp`, `moov` (con `trak/mdia/minf/stbl/stco`) y `mdat`. */
export function fakeVideo(options: FakeVideoOptions = {}): Uint8Array {
  const kind = options.kind ?? "mp4";
  const brand = options.brand ?? (kind === "mov" ? "qt  " : "isom");
  const timescale = options.timescale ?? 1000;
  const duration = Math.round((options.durationSeconds ?? 4) * timescale);
  const ftyp = box("ftyp", ascii(brand), u32(0), ascii(brand));
  const mdat = box("mdat", new Uint8Array(options.mdatBytes ?? 64).fill(7));
  const trak = box(
    "trak",
    box("tkhd", new Uint8Array(84)),
    box(
      "mdia",
      box("mdhd", new Uint8Array(24)),
      box("minf", box("stbl", box("stco", u32(0), u32(1), u32(0)))),
    ),
  );
  const children: Uint8Array[] = [mvhd(options.mvhdVersion ?? 0, timescale, duration), trak];
  if (options.withLocation) {
    if (kind === "mp4") {
      children.push(box("udta", box(COPYRIGHT_XYZ, u32(0x00120000), ascii(LOCATION_TEXT))));
    } else {
      // QuickTime: `meta` sin versión y flags, con `hdlr`, `keys` e `ilst`.
      children.push(
        box(
          "meta",
          box("hdlr", new Uint8Array(24)),
          box("keys", u32(0), u32(1), box("mdta", ascii(LOCATION_KEY))),
          box("ilst", box(u32(1), box("data", u32(1), u32(0), ascii(LOCATION_TEXT)))),
        ),
      );
    }
  }
  if (options.withXmp) children.push(box("uuid", XMP_UUID, ascii(XMP_TEXT)));
  const moov = box("moov", ...children);
  const xmp = options.withXmp ? [box("uuid", XMP_UUID, ascii(XMP_TEXT))] : [];
  return concat(options.moovFirst ? [ftyp, moov, mdat, ...xmp] : [ftyp, mdat, moov, ...xmp]);
}

/** Posición del primer `mdat`, para comprobar que no se movió. */
export function indexOfText(bytes: Uint8Array, text: Uint8Array | string): number {
  const needle = typeof text === "string" ? ascii(text) : text;
  outer: for (let i = 0; i + needle.length <= bytes.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) if (bytes[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

export { COPYRIGHT_XYZ };
