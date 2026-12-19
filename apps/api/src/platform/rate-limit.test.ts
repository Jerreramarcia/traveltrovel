import { describe, expect, it } from "vitest";
import {
  createWorkersRateLimiter,
  InMemoryRateLimiter,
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

describe("createWorkersRateLimiter", () => {
  const binding = (success: boolean, seen: string[] = []): RateLimitBinding => ({
    limit: ({ key }) => {
      seen.push(key);
      return Promise.resolve({ success });
    },
  });

  it("usa el binding del límite pedido y traduce success", async () => {
    const seen: string[] = [];
    const limiter = createWorkersRateLimiter([
      { limit: 5, binding: binding(true, seen) },
      { limit: 3, binding: binding(false) },
    ]);
    expect(await limiter.hit("x", 5, 600)).toEqual({ allowed: true });
    expect(await limiter.hit("y", 3, 600)).toEqual({ allowed: false });
    expect(seen).toEqual(["x"]);
  });

  it("falla si no hay binding para ese límite (error de configuración)", async () => {
    const limiter = createWorkersRateLimiter([{ limit: 5, binding: binding(true) }]);
    await expect(limiter.hit("x", 7, 60)).rejects.toThrow(/7/);
  });

  it("si el binding falla, deja pasar (el límite es una defensa aproximada)", async () => {
    const limiter = createWorkersRateLimiter([
      { limit: 5, binding: { limit: () => Promise.reject(new Error("caído")) } },
    ]);
    expect(await limiter.hit("x", 5, 600)).toEqual({ allowed: true });
  });
});
