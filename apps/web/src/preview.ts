// Refleja `InvitationPreviewSchema` de @app/contracts; se cambia por él cuando se unan las ramas.
export type InvitationPreview = {
  kind: "link" | "personal";
  role: "traveler" | "viewer";
  trip: { name: string; startDate: string; endDate: string };
  inviterFirstName: string;
  memberCount: number;
};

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

// Pide la vista previa pública a la API. 404 y 410 deciden la página; cualquier otro fallo
// (red, 5xx, cuerpo raro) es «no disponible» y la página no lleva datos.
export async function fetchPreview(
  apiUrl: string,
  token: string,
  fetchFn: typeof fetch,
): Promise<PreviewResult> {
  let response: Response;
  try {
    response = await fetchFn(`${apiUrl}/v1/invitaciones/${encodeURIComponent(token)}`, {
      headers: { accept: "application/json" },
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
