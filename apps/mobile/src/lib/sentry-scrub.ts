import type { Breadcrumb, ErrorEvent } from "@sentry/react-native";

const SENSITIVE_HEADERS = new Set(["authorization", "x-refresh-token", "cookie", "set-cookie"]);

function stripSensitive(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => !SENSITIVE_HEADERS.has(name.toLowerCase())),
  );
}

/** Quita de un evento las cabeceras con tokens (el de acceso y el de renovación). */
export function scrubEvent<T extends ErrorEvent>(event: T): T {
  if (event.request?.headers) {
    event.request.headers = stripSensitive(event.request.headers);
  }
  return event;
}

/** Sin query ni fragmento: pueden llevar coordenadas (traslado, búsqueda, sitio inverso). */
const stripUrl = (url: string) => url.replace(/[?#].*$/s, "");

/** Quita de una miga de pan las cabeceras con tokens y la query y el fragmento de su URL. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const data = breadcrumb.data;
  if (data === undefined) return breadcrumb;
  const cleaned: Record<string, unknown> = { ...data };
  for (const key of ["request_headers", "response_headers", "headers"]) {
    const value = cleaned[key];
    if (typeof value === "object" && value !== null) {
      cleaned[key] = stripSensitive(value as Record<string, string>);
    }
  }
  if (typeof cleaned["url"] === "string") cleaned["url"] = stripUrl(cleaned["url"]);
  delete cleaned["http.query"];
  delete cleaned["http.fragment"];
  return { ...breadcrumb, data: cleaned };
}
