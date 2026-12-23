import { describe, expect, it, vi } from "vitest";
import { createApp } from "./main";

const TOKEN = "AAAAAAAAAAAAAAAAAAAAAA";
const env = { API_URL: "https://api.test", APP_LINK_BASE: "traveltrovel://" };
const preview = {
  kind: "link",
  role: "traveler",
  trip: { name: "Kioto", startDate: "2026-10-14", endDate: "2026-10-17" },
  inviterFirstName: "Juanma",
  memberCount: 4,
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function setup(fetchImpl: () => Promise<Response>) {
  const fetchFn = vi.fn(fetchImpl);
  const app = createApp(fetchFn);
  return { fetchFn, get: (path: string) => Promise.resolve(app.request(path, {}, env)) };
}

const ok = () => Promise.resolve(json(preview, 200));

describe("web", () => {
  it("200: página de invitación", async () => {
    const { get, fetchFn } = setup(ok);
    const res = await get(`/i/${TOKEN}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Te invita Juanma");
    expect(html).toContain(`href="traveltrovel://invitacion/${TOKEN}"`);
    expect(fetchFn).toHaveBeenCalledWith(`https://api.test/v1/invitaciones/${TOKEN}`, {
      headers: { accept: "application/json" },
    });
  });

  it("410: página caducada con código 410", async () => {
    const { get } = setup(() =>
      Promise.resolve(json({ error: { code: "INVITATION_EXPIRED", message: "Caducada" } }, 410)),
    );
    const res = await get(`/i/${TOKEN}`);
    expect(res.status).toBe(410);
    expect(await res.text()).toContain("Esta invitación ha caducado");
  });

  it("404: página 404", async () => {
    const { get } = setup(() =>
      Promise.resolve(json({ error: { code: "NOT_FOUND", message: "No encontrado" } }, 404)),
    );
    const res = await get(`/i/${TOKEN}`);
    expect(res.status).toBe(404);
  });

  it("API caída: 502 sin datos", async () => {
    const { get } = setup(() => Promise.reject(new Error("red")));
    const res = await get(`/i/${TOKEN}`);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("Kioto");
  });

  it("API con 500: 502", async () => {
    const { get } = setup(() => Promise.resolve(json({ error: { code: "INTERNAL_ERROR" } }, 500)));
    expect((await get(`/i/${TOKEN}`)).status).toBe(502);
  });

  it("token mal formado: 404 sin llamar a la API", async () => {
    const { get, fetchFn } = setup(ok);
    const res = await get("/i/abc");
    expect(res.status).toBe(404);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("cabeceras de seguridad en toda respuesta HTML", async () => {
    const { get } = setup(ok);
    for (const path of [`/i/${TOKEN}`, "/i/abc"]) {
      const res = await get(path);
      expect(res.headers.get("content-security-policy")).toBe(
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
      );
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("content-type")).toContain("text/html");
    }
  });

  it("con binding de servicio: llama a la API por él y le pasa la IP del visitante", async () => {
    const urlFetch = vi.fn(ok);
    const service = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(ok);
    const app = createApp(urlFetch);
    const res = await app.request(
      `/i/${TOKEN}`,
      { headers: { "cf-connecting-ip": "203.0.113.9" } },
      { ...env, API: { fetch: service } },
    );
    expect(res.status).toBe(200);
    expect(urlFetch).not.toHaveBeenCalled();
    expect(service).toHaveBeenCalledWith(`https://api.test/v1/invitaciones/${TOKEN}`, {
      headers: { accept: "application/json", "cf-connecting-ip": "203.0.113.9" },
    });
  });

  it("con binding de servicio: un 404 de la API es la página 404, no un 502", async () => {
    const service = () =>
      Promise.resolve(json({ error: { code: "NOT_FOUND", message: "No encontrado" } }, 404));
    const app = createApp(() => Promise.reject(new Error("no debería usarse la URL")));
    const res = await app.request(`/i/${TOKEN}`, {}, { ...env, API: { fetch: service } });
    expect(res.status).toBe(404);
  });

  it("sin binding no pasa ninguna IP a la API", async () => {
    const { fetchFn } = setup(ok);
    const app = createApp(fetchFn);
    await app.request(`/i/${TOKEN}`, { headers: { "cf-connecting-ip": "203.0.113.9" } }, env);
    expect(fetchFn).toHaveBeenCalledWith(`https://api.test/v1/invitaciones/${TOKEN}`, {
      headers: { accept: "application/json" },
    });
  });

  it("GET /health", async () => {
    const { get } = setup(ok);
    const res = await get("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});
