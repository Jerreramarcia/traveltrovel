import { describe, expect, it } from "vitest";
import { inspectJpegMetadata, stripJpegMetadata } from "./jpeg-metadata.js";
import {
  jpegAndroid,
  jpegEverything,
  jpegEverythingStripped,
  jpegIos,
  jpegIosStripped,
  jpegIptc,
  jpegXmp,
} from "./testing/jpeg-fixtures.js";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SOS = [0xff, 0xda, 0x00, 0x02];

describe("inspectJpegMetadata", () => {
  it("none con lo que escribe Android (solo JFIF) y con un APP2 ICC", () => {
    expect(inspectJpegMetadata(jpegAndroid())).toBe("none");
    expect(inspectJpegMetadata(jpegIosStripped())).toBe("none");
  });
  it("exif con el APP1 Exif que escribe iOS, xmp con APP1 XMP, iptc con APP13", () => {
    expect(inspectJpegMetadata(jpegIos())).toBe("exif");
    expect(inspectJpegMetadata(jpegXmp())).toBe("xmp");
    expect(inspectJpegMetadata(jpegIptc())).toBe("iptc");
  });
  it("cualquier otro APP1 también cuenta como metadatos", () => {
    const bytes = [0xff, 0xd8, 0xff, 0xe1, 0x00, 0x04, 0x61, 0x62, ...SOS];
    expect(inspectJpegMetadata(new Uint8Array(bytes))).toBe("xmp");
  });
  it("unreadable si un marcador no empieza por 0xFF", () => {
    // SOI, APP0 de longitud 4 y luego un byte que no es 0xFF donde va el siguiente marcador.
    const bytes = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0x12, 0xe1, 0x00, 0x08];
    expect(inspectJpegMetadata(new Uint8Array([...bytes, ...SOS]))).toBe("unreadable");
  });
  it("unreadable si un segmento declara una longitud menor que 2 o se sale de los bytes", () => {
    expect(inspectJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01, ...SOS]))).toBe(
      "unreadable",
    );
    expect(inspectJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]))).toBe(
      "unreadable",
    );
  });
  it("unreadable si no llega a SOS", () => {
    expect(inspectJpegMetadata(jpegAndroid().subarray(0, 30))).toBe("unreadable");
    expect(inspectJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff]))).toBe("unreadable");
  });
  it("lo que no se puede recorrer gana a los metadatos que haya antes", () => {
    // APP1 de longitud 4: solo "Ex" es suyo; "if\0\0" queda fuera, donde va el siguiente marcador.
    const bytes = [0xff, 0xd8, 0xff, 0xe1, 0x00, 0x04, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
    expect(inspectJpegMetadata(new Uint8Array(bytes))).toBe("unreadable");
  });
  it("unreadable si no es JPEG", () => {
    expect(inspectJpegMetadata(PNG)).toBe("unreadable");
  });
});

describe("stripJpegMetadata", () => {
  it("quita el APP1 Exif de iOS y conserva JFIF, el perfil ICC y la imagen", () => {
    const stripped = stripJpegMetadata(jpegIos());
    expect(stripped).toEqual(jpegIosStripped());
    expect(inspectJpegMetadata(stripped)).toBe("none");
  });
  it("quita XMP, APP13 y el resto de APP3–APP15, y el relleno entre segmentos", () => {
    const stripped = stripJpegMetadata(jpegEverything());
    expect(stripped).toEqual(jpegEverythingStripped());
    expect(inspectJpegMetadata(stripped)).toBe("none");
    expect(inspectJpegMetadata(stripJpegMetadata(jpegXmp()))).toBe("none");
    expect(inspectJpegMetadata(stripJpegMetadata(jpegIptc()))).toBe("none");
  });
  it("lo que escribe Android sale igual", () => {
    expect(stripJpegMetadata(jpegAndroid())).toEqual(jpegAndroid());
  });
  it("lanza JPEG_UNREADABLE si no se puede recorrer", () => {
    expect(() => stripJpegMetadata(PNG)).toThrow("JPEG_UNREADABLE");
    expect(() => stripJpegMetadata(jpegIos().subarray(0, 40))).toThrow("JPEG_UNREADABLE");
  });
});
