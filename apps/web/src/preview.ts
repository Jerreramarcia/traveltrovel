import type { InvitationPreview } from "@app/contracts";

// Solo el tipo: el esquema zod de @app/contracts engordaría el Worker. `isPreview` comprueba su forma.
export type { InvitationPreview };

export type PreviewResult =
  | { status: "ok"; preview: InvitationPreview }
  | { status: "expired" }
  | { status: "notFound" }
  | { status: "unavailable" };

function isPreview(value: unknown): value is InvitationPreview {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const trip = v["trip"] as Record<string, unknown> | null | undefined;
  return (
    (v["kind"] === "link" || v["kind"] === "personal") &&
    (v["role"] === "traveler" || v["role"] === "viewer") &&
    typeof v["inviterFirstName"] === "string" &&
    typeof v["memberCount"] === "number" &&
    typeof trip === "object" &&
    trip !== null &&
    typeof trip["name"] === "string" &&
    typeof trip["startDate"] === "string" &&
    typeof trip["endDate"] === "string"
  );
}

/** Cómo se llega a la API: el binding de servicio (`env.API.fetch`) o, sin él, `fetch`. */
export type PreviewFetch = (url: string, init: RequestInit) => Promise<Response>;

// Pide la vista previa pública a la API. 404 y 410 deciden la página; cualquier otro fallo
// (red, 5xx, cuerpo raro) es «no disponible» y la página no lleva datos. `clientIp` es la IP del
// visitante, para que la API le cuente en su propio cupo (solo llega por el binding).
export async function fetchPreview(
  apiUrl: string,
  token: string,
  fetchFn: PreviewFetch,
  clientIp?: string,
): Promise<PreviewResult> {
  let response: Response;
  try {
    response = await fetchFn(`${apiUrl}/v1/invitaciones/${encodeURIComponent(token)}`, {
      headers: {
        accept: "application/json",
        ...(clientIp ? { "cf-connecting-ip": clientIp } : {}),
      },
    });
  } catch {
    return { status: "unavailable" };
  }
  if (response.status === 404) return { status: "notFound" };
  if (response.status === 410) return { status: "expired" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const body: unknown = await response.json();
    return isPreview(body) ? { status: "ok", preview: body } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}
