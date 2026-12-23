import { Hono } from "hono";
import {
  renderExpiredPage,
  renderInvitationPage,
  renderNotFoundPage,
  renderUnavailablePage,
} from "./page";
import { fetchPreview, type PreviewFetch } from "./preview";

/** El binding de servicio a la API (`services` en wrangler.jsonc); solo su `fetch`. */
type ApiService = { fetch(input: string, init?: RequestInit): Promise<Response> };

type Bindings = { API_URL: string; APP_LINK_BASE: string; API?: ApiService };

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

// Todas las respuestas HTML llevan estas cabeceras: la página no carga nada de fuera.
const HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
  "Cache-Control": "no-store",
} as const;

function html(body: string, status: 200 | 404 | 410 | 502): Response {
  return new Response(body, { status, headers: HTML_HEADERS });
}

export function createApp(fetchFn: PreviewFetch = (url, init) => fetch(url, init)) {
  const app = new Hono<{ Bindings: Bindings }>();

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.get("/i/:token", async (c) => {
    const token = c.req.param("token");
    // Un token mal formado ni siquiera llega a la API.
    if (!TOKEN_PATTERN.test(token)) return html(renderNotFoundPage(), 404);

    // En staging y producción la API se llama por el binding de servicio: un Worker no puede
    // pedir por URL a otro de la misma zona workers.dev (error 1042 de Cloudflare). Por el
    // binding la API ya no ve al visitante, así que se le pasa su `cf-connecting-ip` y su límite
    // por IP sigue contando a cada visitante por separado (y no a todos en el cupo del Worker).
    // No abre ninguna vía nueva para falsearla: al binding no se llega desde Internet, solo desde
    // este Worker, y lo que se pasa es la `cf-connecting-ip` que Cloudflare puso en la petición
    // del visitante, la misma en la que la API ya confía cuando se la llama directamente (quien
    // pudiera falsearla aquí podría hacerlo igual contra la API). Por eso no hay un segundo límite
    // en este Worker. Sin binding (local y tests) se usa la URL y no se pasa nada.
    const api = c.env.API;
    const result = api
      ? await fetchPreview(
          c.env.API_URL,
          token,
          (url, init) => api.fetch(url, init),
          c.req.header("cf-connecting-ip"),
        )
      : await fetchPreview(c.env.API_URL, token, fetchFn);
    switch (result.status) {
      case "ok":
        return html(
          renderInvitationPage(result.preview, {
            appLink: `${c.env.APP_LINK_BASE}invitacion/${token}`,
            pageUrl: `${new URL(c.req.url).origin}/i/${token}`,
          }),
          200,
        );
      case "expired":
        return html(renderExpiredPage(), 410);
      case "notFound":
        return html(renderNotFoundPage(), 404);
      case "unavailable":
        return html(renderUnavailablePage(), 502);
    }
  });

  app.notFound(() => html(renderNotFoundPage(), 404));

  return app;
}

export default createApp();
