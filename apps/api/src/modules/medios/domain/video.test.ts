import { describe, expect, it } from "vitest";
import { parseByteRange, videoKeys } from "./video.js";

describe("parseByteRange", () => {
  it("sin cabecera, entero", () => {
    expect(parseByteRange(undefined, 100)).toEqual({ kind: "full" });
  });
  it("a-b, a- y -n", () => {
    expect(parseByteRange("bytes=0-1023", 5000)).toEqual({
      kind: "range",
      offset: 0,
      length: 1024,
    });
    expect(parseByteRange("bytes=10-", 100)).toEqual({ kind: "range", offset: 10, length: 90 });
    expect(parseByteRange("bytes=-30", 100)).toEqual({ kind: "range", offset: 70, length: 30 });
    expect(parseByteRange("bytes=-500", 100)).toEqual({ kind: "range", offset: 0, length: 100 });
  });
  it("el final se recorta al fichero", () => {
    expect(parseByteRange("bytes=90-500", 100)).toEqual({ kind: "range", offset: 90, length: 10 });
  });
  it("fuera del fichero no es satisfacible", () => {
    expect(parseByteRange("bytes=100-", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseByteRange("bytes=500-600", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseByteRange("bytes=-0", 100)).toEqual({ kind: "unsatisfiable" });
  });
  it("lo que no se entiende se sirve entero", () => {
    for (const h of ["items=0-1", "bytes=0-1,5-9", "bytes=-", "bytes=abc", "bytes=9-3"]) {
      expect(parseByteRange(h, 100)).toEqual({ kind: "full" });
    }
  });
});

describe("videoKeys", () => {
  it("vídeo y portada bajo el intento", () => {
    expect(videoKeys("t", "v", "a")).toEqual({
      storageKey: "trips/t/videos/v/a",
      posterKey: "trips/t/videos/v/a-poster",
    });
  });
});
