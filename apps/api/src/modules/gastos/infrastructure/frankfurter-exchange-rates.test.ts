import { afterEach, describe, expect, it, vi } from "vitest";
import { CURRENCIES, DomainError } from "@app/shared";
import { InMemoryExpenseRepository } from "./in-memory-expense-repository.js";
import { crossRate } from "../domain/rates.js";
import { FrankfurterExchangeRates } from "./frankfurter-exchange-rates.js";

const BASE = "https://rates.test/v1";
const TODAY = "2026-12-23";

/** Respuesta de Frankfurter: todas las divisas salvo EUR (la base), con JPY = 162.53. */
function body(date: string, overrides: Record<string, number> = {}) {
  const rates: Record<string, number> = {};
  for (const c of CURRENCIES) if (c !== "EUR") rates[c] = 2;
  rates.JPY = 162.53;
  rates.USD = 1.0852;
  return JSON.stringify({ amount: 1, base: "EUR", date, rates: { ...rates, ...overrides } });
}

function setup(respond: (url: string, init?: RequestInit) => Promise<Response>) {
  const fetchFake = vi.fn(respond);
  const repo = new InMemoryExpenseRepository();
  const service = new FrankfurterExchangeRates({
    baseUrl: BASE,
    fetch: fetchFake as unknown as typeof fetch,
    repo,
    today: () => TODAY,
    timeoutMs: 5000,
  });
  return { fetchFake, repo, service };
}

const ok = (date: string) => () => Promise.resolve(new Response(body(date)));

afterEach(() => vi.useRealTimers());

describe("FrankfurterExchangeRates", () => {
  it("pide un día pasado una vez y la segunda sale de la caché", async () => {
    const { fetchFake, service } = setup(ok("2026-12-18"));
    const first = await service.eurRatesOn("2026-12-18");
    const second = await service.eurRatesOn("2026-12-18");
    expect(fetchFake).toHaveBeenCalledTimes(1);
    expect(fetchFake.mock.calls[0]?.[0]).toBe(`${BASE}/2026-12-18?base=EUR`);
    expect(second).toEqual(first);
  });

  it("añade EUR=1, conserva los literales y trae las 31 divisas", async () => {
    const { service } = setup(ok("2026-12-18"));
    const { rates, publishedDate } = await service.eurRatesOn("2026-12-18");
    expect(rates.EUR).toBe("1");
    expect(rates.JPY).toBe("162.53");
    expect(rates.USD).toBe("1.0852");
    expect(Object.keys(rates).sort()).toEqual([...CURRENCIES].sort());
    expect(publishedDate).toBe("2026-12-18");
  });

  it("fin de semana: publishedDate es el día hábil anterior y la caché sirve el día pedido", async () => {
    const { fetchFake, service } = setup(ok("2026-12-18"));
    const first = await service.eurRatesOn("2026-12-20");
    expect(first.publishedDate).toBe("2026-12-18");
    await service.eurRatesOn("2026-12-20");
    expect(fetchFake).toHaveBeenCalledTimes(1);
  });

  it("hoy pide latest y no guarda (el BCE aún puede no haber publicado)", async () => {
    const { fetchFake, repo, service } = setup(ok("2026-12-22"));
    const first = await service.eurRatesOn(TODAY);
    expect(fetchFake.mock.calls[0]?.[0]).toBe(`${BASE}/latest?base=EUR`);
    expect(first.publishedDate).toBe("2026-12-22");
    expect(await repo.getRates(TODAY)).toBeNull();
    expect(await repo.getRates("2026-12-22")).toBeNull();
    await service.eurRatesOn(TODAY);
    expect(fetchFake).toHaveBeenCalledTimes(2);
  });

  it("un día pasado guardado sin USD se vuelve a pedir y se guarda completo", async () => {
    const { fetchFake, repo, service } = setup(ok("2026-12-18"));
    await repo.putRates("2026-12-18", { EUR: "1", JPY: "162.53" }, "2026-12-18");
    const { rates } = await service.eurRatesOn("2026-12-18");
    expect(fetchFake).toHaveBeenCalledTimes(1);
    expect(rates.USD).toBe("1.0852");
    expect(Object.keys((await repo.getRates("2026-12-18"))?.rates ?? {}).sort()).toEqual(
      [...CURRENCIES].sort(),
    );
  });

  it("si getRates o putRates lanzan, devuelve igual la respuesta buena", async () => {
    const { repo, service } = setup(ok("2026-12-18"));
    vi.spyOn(repo, "getRates").mockRejectedValue(new Error("db down"));
    vi.spyOn(repo, "putRates").mockRejectedValue(new Error("db down"));
    const { rates, publishedDate } = await service.eurRatesOn("2026-12-18");
    expect(rates.USD).toBe("1.0852");
    expect(publishedDate).toBe("2026-12-18");
  });

  it("fecha futura pide latest y no guarda", async () => {
    const { fetchFake, repo, service } = setup(ok("2026-12-22"));
    await service.eurRatesOn("2027-01-05");
    expect(fetchFake.mock.calls[0]?.[0]).toBe(`${BASE}/latest?base=EUR`);
    expect(await repo.getRates("2027-01-05")).toBeNull();
  });

  it("un error 500 da RATES_UNAVAILABLE 503 y no guarda", async () => {
    const { repo, service } = setup(() => Promise.resolve(new Response("boom", { status: 500 })));
    const error = await service.eurRatesOn("2026-12-18").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({ code: "RATES_UNAVAILABLE", status: 503 });
    expect(await repo.getRates("2026-12-18")).toBeNull();
  });

  it("red caída da RATES_UNAVAILABLE", async () => {
    const { service } = setup(() => Promise.reject(new TypeError("fetch failed")));
    await expect(service.eurRatesOn("2026-12-18")).rejects.toMatchObject({
      code: "RATES_UNAVAILABLE",
      status: 503,
    });
  });

  it("cuerpo que no es JSON da RATES_UNAVAILABLE", async () => {
    const { service } = setup(() => Promise.resolve(new Response("<html>")));
    await expect(service.eurRatesOn("2026-12-18")).rejects.toMatchObject({
      code: "RATES_UNAVAILABLE",
    });
  });

  it("si falta una divisa, guarda lo que hay y solo falla la conversión que la necesita", async () => {
    const rates: Record<string, number> = { USD: 1.0852 };
    for (const c of CURRENCIES) if (c !== "EUR" && c !== "THB" && c !== "USD") rates[c] = 2;
    const { repo, service } = setup(() =>
      Promise.resolve(new Response(JSON.stringify({ base: "EUR", date: "2026-12-18", rates }))),
    );
    const { rates: got } = await service.eurRatesOn("2026-12-18");
    expect(crossRate(got, "USD", "EUR")).toBe("0.921489126428");
    expect(got.THB).toBeUndefined();
    expect((await repo.getRates("2026-12-18"))?.rates.THB).toBeUndefined();
    expect(() => crossRate(got, "THB", "EUR")).toThrow(
      expect.objectContaining({ code: "RATES_UNAVAILABLE", status: 503 }) as Error,
    );
    expect(() => crossRate(got, "EUR", "THB")).toThrow(
      expect.objectContaining({ code: "RATES_UNAVAILABLE", status: 503 }) as Error,
    );
  });

  it("una respuesta sin ninguna divisa aparte del euro da RATES_UNAVAILABLE y no guarda", async () => {
    const { repo, service } = setup(() =>
      Promise.resolve(new Response(JSON.stringify({ base: "EUR", date: "2026-12-18", rates: {} }))),
    );
    await expect(service.eurRatesOn("2026-12-18")).rejects.toMatchObject({
      code: "RATES_UNAVAILABLE",
    });
    expect(await repo.getRates("2026-12-18")).toBeNull();
  });

  it("6 s de espera: aborta a los 5 s y da RATES_UNAVAILABLE", async () => {
    vi.useFakeTimers();
    let aborted = false;
    const { service } = setup(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    const outcome = service.eurRatesOn("2026-12-18").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(6000);
    expect(aborted).toBe(true);
    expect(await outcome).toMatchObject({ code: "RATES_UNAVAILABLE", status: 503 });
  });
});
