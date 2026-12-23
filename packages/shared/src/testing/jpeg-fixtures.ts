// JPEG reales para los tests (solo tests: nunca se importa desde el código de la app ni de la API).
// Una imagen de 1×1 px gris en JPEG base que se puede decodificar, con los segmentos que escribe
// cada plataforma delante: `jpegData` de UIKit (iOS) añade un APP1 Exif pequeño y un APP2 ICC;
// `Bitmap.compress` (Android) solo JFIF.

const ascii = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));

/** Un segmento: 0xFF, marcador, longitud (incluye sus 2 bytes) y contenido. */
const segment = (marker: number, payload: readonly number[]): number[] => {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
};

const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];

const JFIF = segment(0xe0, [
  ...ascii("JFIF"),
  0x00,
  0x01,
  0x01,
  0x00,
  0x00,
  0x48,
  0x00,
  0x48,
  0x00,
  0x00,
]);

/**
 * APP1 Exif como el de `jpegData` de UIKit: TIFF big-endian con IFD0 (Orientation = 1 y puntero al
 * IFD Exif) e IFD Exif (ColorSpace = 1, PixelXDimension = 1, PixelYDimension = 1).
 */
// prettier-ignore
const EXIF_IOS = segment(0xe1, [
  ...ascii("Exif"), 0x00, 0x00,
  // Cabecera TIFF: "MM", 42, IFD0 en el byte 8.
  0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
  // IFD0: 2 entradas.
  0x00, 0x02,
  0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, // Orientation
  0x87, 0x69, 0x00, 0x04, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x26, // ExifIFD en el 38
  0x00, 0x00, 0x00, 0x00,
  // IFD Exif: 3 entradas.
  0x00, 0x03,
  0xa0, 0x01, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, // ColorSpace
  0xa0, 0x02, 0x00, 0x04, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, // PixelXDimension
  0xa0, 0x03, 0x00, 0x04, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, // PixelYDimension
  0x00, 0x00, 0x00, 0x00,
]);

/** APP1 XMP con una ubicación dentro. */
const XMP = segment(0xe1, [
  ...ascii("http://ns.adobe.com/xap/1.0/"),
  0x00,
  ...ascii(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
      '<rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="35,0N"/>' +
      "</rdf:RDF></x:xmpmeta>",
  ),
]);

/** APP13 de Photoshop con un bloque IPTC vacío. */
// prettier-ignore
const IPTC = segment(0xed, [
  ...ascii("Photoshop 3.0"), 0x00,
  ...ascii("8BIM"), 0x04, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
]);

/** APP2 con la cabecera de un perfil ICC (abreviado: es lo que se conserva, no se interpreta). */
const ICC = segment(0xe2, [
  ...ascii("ICC_PROFILE"),
  0x00,
  0x01,
  0x01,
  ...new Array<number>(16).fill(0),
]);

/** Tablas, cabecera de la imagen, un barrido de 1×1 px gris (DC 0, EOB) y fin. */
const IMAGE = [
  ...segment(0xdb, [0x00, ...new Array<number>(64).fill(0x01)]), // DQT
  ...segment(0xc0, [0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]), // SOF0 1×1, 1 comp.
  ...segment(0xc4, [0x00, 0x01, ...new Array<number>(15).fill(0), 0x00]), // DHT DC: "0" → 0
  ...segment(0xc4, [0x10, 0x01, ...new Array<number>(15).fill(0), 0x00]), // DHT AC: "0" → EOB
  ...segment(0xda, [0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]), // SOS
  0x3f, // DC "0", AC "0" (EOB) y relleno con unos
  ...EOI,
];

const jpeg = (...parts: number[][]) => new Uint8Array(parts.flat());

/** Lo que escribe Android (`Bitmap.compress`): solo JFIF. */
export const jpegAndroid = () => jpeg(SOI, JFIF, IMAGE);
/** Lo que escribe iOS (`UIImage.jpegData`): JFIF, APP1 Exif y APP2 ICC. */
export const jpegIos = () => jpeg(SOI, JFIF, EXIF_IOS, ICC, IMAGE);
/** `jpegIos` sin metadatos: JFIF y el perfil ICC se quedan. */
export const jpegIosStripped = () => jpeg(SOI, JFIF, ICC, IMAGE);
/** Con un APP1 XMP. */
export const jpegXmp = () => jpeg(SOI, JFIF, XMP, IMAGE);
/** Con un APP13 IPTC. */
export const jpegIptc = () => jpeg(SOI, JFIF, IPTC, IMAGE);
/** Con todo: Exif, XMP, ICC, IPTC, relleno entre segmentos y otro APPn (APP14). */
export const jpegEverything = () =>
  jpeg(SOI, JFIF, EXIF_IOS, [0xff], XMP, ICC, IPTC, segment(0xee, ascii("Adobe")), IMAGE);
/** `jpegEverything` sin metadatos. */
export const jpegEverythingStripped = () => jpeg(SOI, JFIF, ICC, IMAGE);
