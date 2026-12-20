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

/** Quita de una miga de pan las cabeceras con tokens. */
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
  return { ...breadcrumb, data: cleaned };
}
