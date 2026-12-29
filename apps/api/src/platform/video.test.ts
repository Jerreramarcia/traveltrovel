import { describe, expect, it } from "vitest";
import { inspectVideo, stripVideoMetadata } from "./video.js";
import {
  box,
  box64,
  COPYRIGHT_XYZ,
  fakeVideo,
  indexOfText,
  LOCATION_KEY,
  XMP_UUID,
} from "./testing/video-fixtures.js";

describe("inspectVideo", () => {
  it("lee la duración de mvhd versión 0 y 1", () => {
    expect(inspectVideo(fakeVideo({ durationSeconds: 4, mvhdVersion: 0 }))).toEqual({
      contentType: "video/mp4",
      durationSeconds: 4,
    });
    expect(
      inspectVideo(fakeVideo({ durationSeconds: 12.5, mvhdVersion: 1, timescale: 600 })),
    ).toEqual({
      contentType: "video/mp4",
      durationSeconds: 12.5,
    });
  });

  it("distingue MOV (qt) y acepta todas las marcas", () => {
    expect(inspectVideo(fakeVideo({ kind: "mov" }))?.contentType).toBe("video/quicktime");
    for (const brand of ["isom", "iso2", "mp41", "mp42", "avc1", "M4V "]) {
      expect(inspectVideo(fakeVideo({ brand }))?.contentType).toBe("video/mp4");
    }
  });

  it("acepta moov antes de mdat y cajas de 64 bits", () => {
    expect(inspectVideo(fakeVideo({ moovFirst: true }))).not.toBeNull();
    const ftyp = box("ftyp", new TextEncoder().encode("isom"), new Uint8Array(8));
    const v = fakeVideo();
    const moovAt = indexOfText(v, "moov") - 4;
    const wrapped = new Uint8Array([
      ...ftyp,
      ...box64("free", new Uint8Array(3)),
      ...v.slice(moovAt),
    ]);
    expect(inspectVideo(wrapped)?.durationSeconds).toBe(4);
  });

  it("devuelve null si no es un MP4 o MOV legible", () => {
    expect(inspectVideo(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))).toBeNull();
    expect(inspectVideo(new Uint8Array(0))).toBeNull();
    expect(inspectVideo(fakeVideo({ brand: "zzzz" }))).toBeNull();
    // Sin moov.
    expect(
      inspectVideo(box("ftyp", new TextEncoder().encode("isom"), new Uint8Array(8))),
    ).toBeNull();
    // Truncado: la caja dice más de lo que hay.
    const v = fakeVideo();
    expect(inspectVideo(v.slice(0, v.length - 10))).toBeNull();
    // Timescale 0.
    expect(inspectVideo(fakeVideo({ timescale: 0 }))).toBeNull();
  });
});

describe("stripVideoMetadata", () => {
  it("MP4 con moov/udta/©xyz: tipo free, mismo tamaño, sin ubicación", () => {
    const src = fakeVideo({ withLocation: true });
    const original = src.slice();
    expect(indexOfText(src, COPYRIGHT_XYZ)).toBeGreaterThan(0);
    const out = stripVideoMetadata(src);
    // En sitio: los mismos bytes, sin copia.
    expect(out).toBe(src);
    expect(out.buffer).toBe(src.buffer);
    expect(out.length).toBe(src.length);
    expect(indexOfText(out, COPYRIGHT_XYZ)).toBe(-1);
    expect(indexOfText(out, "udta")).toBe(-1);
    expect(indexOfText(out, "+40.4168")).toBe(-1);
    expect(indexOfText(out, "free")).toBeGreaterThan(0);
    // mdat y moov, donde estaban.
    expect(indexOfText(out, "mdat")).toBe(indexOfText(original, "mdat"));
    expect(inspectVideo(out)).toEqual(inspectVideo(original));
  });

  it("MOV con moov/meta (ISO6709): tipo free, mismo tamaño, sin ubicación", () => {
    const src = fakeVideo({ kind: "mov", withLocation: true });
    const original = src.slice();
    expect(indexOfText(src, LOCATION_KEY)).toBeGreaterThan(0);
    const out = stripVideoMetadata(src);
    expect(out).toBe(src);
    expect(out.length).toBe(original.length);
    expect(indexOfText(out, LOCATION_KEY)).toBe(-1);
    expect(indexOfText(out, "ISO6709")).toBe(-1);
    expect(indexOfText(out, "meta")).toBe(-1);
    expect(indexOfText(out, "mdat")).toBe(indexOfText(original, "mdat"));
    expect(inspectVideo(out)?.contentType).toBe("video/quicktime");
  });

  it("cambia udta y meta a cualquier profundidad y la meta de primer nivel", () => {
    const mvhdBody = new Uint8Array(100);
    mvhdBody.set([0x03, 0xe8], 14); // timescale 1000
    const deep = box(
      "moov",
      box("mvhd", mvhdBody),
      box(
        "trak",
        box("udta", box("name", new Uint8Array(4))),
        box("mdia", box("meta", new Uint8Array(12))),
      ),
    );
    const top = box("meta", new TextEncoder().encode("secreto"));
    const ftyp = box("ftyp", new TextEncoder().encode("isom"), new Uint8Array(8));
    const src = new Uint8Array([...ftyp, ...deep, ...top]);
    const length = src.length;
    const out = stripVideoMetadata(src);
    expect(out.length).toBe(length);
    expect(indexOfText(out, "udta")).toBe(-1);
    expect(indexOfText(out, "meta")).toBe(-1);
    expect(indexOfText(out, "secreto")).toBe(-1);
  });

  it("cambia a free las cajas uuid (XMP con GPS), de primer nivel y dentro de moov", () => {
    const src = fakeVideo({ withXmp: true });
    const original = src.slice();
    expect(indexOfText(src, "GPSLatitude")).toBeGreaterThan(0);
    const out = stripVideoMetadata(src);
    expect(out.length).toBe(original.length);
    expect(indexOfText(out, "uuid")).toBe(-1);
    expect(indexOfText(out, "GPSLatitude")).toBe(-1);
    expect(indexOfText(out, XMP_UUID)).toBe(-1);
    expect(indexOfText(out, "mdat")).toBe(indexOfText(original, "mdat"));
    expect(inspectVideo(out)).toEqual(inspectVideo(original));
  });

  it("un vídeo sin metadatos queda igual", () => {
    const src = fakeVideo();
    const original = src.slice();
    expect(stripVideoMetadata(src)).toEqual(original);
  });

  it("lanza si no se puede recorrer", () => {
    expect(() => stripVideoMetadata(new Uint8Array([1, 2, 3]))).toThrow();
  });
});
