const SENSITIVE_KEYS = new Set([
  "token",
  "accesstoken",
  "refreshtoken",
  "password",
  "authorization",
  "cookie",
  "verifier",
  "x-refresh-token",
]);

const EMAIL = /[^\s@,;:'"<>()]+@[^\s@,;:'"<>()]+\.[^\s@,;:'"<>()]+/g;
const QUERY_PARAMS = /\s*params:[\s\S]*$/;
/** Consulta y fragmento de una URL: pueden llevar la ubicación de la persona (`/lugares/traslado`). */
const URL_QUERY = /(https?:\/\/[^\s?#]*)[?#][^\s]*/g;

function redactString(value: string): string {
  return value.replace(QUERY_PARAMS, "").replace(URL_QUERY, "$1").replace(EMAIL, "«email»");
}

function walk(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return redactString(value);
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "«circular»";
  seen.add(value);
  if (value instanceof Date) return new Date(value);
  if (value instanceof Error) {
    // Nunca la traza: puede arrastrar valores; solo nombre y mensaje limpio.
    return { name: value.name, message: redactString(value.message) };
  }
  if (Array.isArray(value)) return value.map((item) => walk(item, seen));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEYS.has(key.toLowerCase()) ? "«redacted»" : walk(item, seen),
    ]),
  );
}

/**
 * Copia profunda sin datos personales: correos a `«email»`, URLs sin su consulta (`?…`), claves sensibles a `«redacted»`
 * y, en mensajes de error, sin el sufijo `params: …` de las consultas SQL fallidas.
 */
export function redact(value: unknown): unknown {
  return walk(value, new WeakSet());
}
