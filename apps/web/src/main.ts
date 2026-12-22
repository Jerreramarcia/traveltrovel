import { Hono } from "hono";
import {
  renderExpiredPage,
  renderInvitationPage,
  renderNotFoundPage,
  renderUnavailablePage,
} from "./page";
import { fetchPreview } from "./preview";

type Bindings = { API_URL: string; APP_LINK_BASE: string };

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

export function createApp(fetchFn: typeof fetch = (...args) => fetch(...args)) {
  const app = new Hono<{ Bindings: Bindings }>();

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.get("/i/:token", async (c) => {
    const token = c.req.param("token");
    // Un token mal formado ni siquiera llega a la API.
    if (!TOKEN_PATTERN.test(token)) return html(renderNotFoundPage(), 404);

    const result = await fetchPreview(c.env.API_URL, token, fetchFn);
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
