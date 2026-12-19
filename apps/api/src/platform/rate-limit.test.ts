import { describe, expect, it } from "vitest";
import {
  createWorkersRateLimiter,
  InMemoryRateLimiter,
  scaledLimit,
  type RateLimitBinding,
} from "./rate-limit.js";

describe("InMemoryRateLimiter", () => {
  it("permite hasta el límite dentro de la ventana y corta el siguiente", async () => {
    const limiter = new InMemoryRateLimiter(() => 0);
    for (let i = 0; i < 5; i++) expect((await limiter.hit("k", 5, 600)).allowed).toBe(true);
    expect((await limiter.hit("k", 5, 600)).allowed).toBe(false);
  });

  it("cuenta cada clave por separado", async () => {
    const limiter = new InMemoryRateLimiter(() => 0);
    await limiter.hit("a", 1, 60);
    expect((await limiter.hit("a", 1, 60)).allowed).toBe(false);
    expect((await limiter.hit("b", 1, 60)).allowed).toBe(true);
  });

  it("abre una ventana nueva cuando pasa el periodo", async () => {
    let now = 0;
    const limiter = new InMemoryRateLimiter(() => now);
    await limiter.hit("k", 1, 60);
    expect((await limiter.hit("k", 1, 60)).allowed).toBe(false);
    now = 60_000;
    expect((await limiter.hit("k", 1, 60)).allowed).toBe(true);
  });
});

describe("scaledLimit", () => {
  it("escala cada política a su equivalente en 60 s, con mínimo 1", () => {
    expect(scaledLimit(5, 600)).toBe(1);
    expect(scaledLimit(3, 600)).toBe(1);
    expect(scaledLimit(20, 3600)).toBe(1);
    expect(scaledLimit(10, 300)).toBe(2);
    expect(scaledLimit(30, 60)).toBe(30);
  });
});

describe("createWorkersRateLimiter", () => {
  const binding = (success: boolean, seen: string[] = []): RateLimitBinding => ({
    limit: ({ key }) => {
      seen.push(key);
      return Promise.resolve({ success });
    },
  });

  it("elige el binding del límite escalado y traduce success", async () => {
    const seenOne: string[] = [];
    const seenTwo: string[] = [];
    const limiter = createWorkersRateLimiter([
      { limit: 1, binding: binding(true, seenOne) },
      { limit: 2, binding: binding(false, seenTwo) },
    ]);
    // 5 por 10 min, 3 por 10 min y 20 por hora caen todas en el binding de 1 por 60 s.
    expect(await limiter.hit("a", 5, 600)).toEqual({ allowed: true });
    expect(await limiter.hit("b", 3, 600)).toEqual({ allowed: true });
    expect(await limiter.hit("c", 20, 3600)).toEqual({ allowed: true });
    // 10 por 5 min escala a 2 por 60 s.
    expect(await limiter.hit("d", 10, 300)).toEqual({ allowed: false });
    expect(seenOne).toEqual(["a", "b", "c"]);
    expect(seenTwo).toEqual(["d"]);
  });

  it("falla si no hay binding para el límite escalado (error de configuración)", async () => {
    const limiter = createWorkersRateLimiter([{ limit: 1, binding: binding(true) }]);
    await expect(limiter.hit("x", 30, 60)).rejects.toThrow(/30/);
  });

  it("si el binding falla, deja pasar (el límite es una defensa aproximada)", async () => {
    const limiter = createWorkersRateLimiter([
      { limit: 1, binding: { limit: () => Promise.reject(new Error("caído")) } },
    ]);
    expect(await limiter.hit("x", 5, 600)).toEqual({ allowed: true });
  });
});
