import { DomainError } from "@app/shared";
import { isValidTakenAt } from "../domain/photo.js";
import type { PhotoCursor } from "./photo-repository.js";

// La paginación de las listas de fotos y de vídeos del viaje: por `takenAt` (sin fecha al final) y
// luego id, con un cursor (el último de la página) opaco para la app.

const invalid = () => new DomainError("INVALID_REQUEST", "Petición no válida", 400);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function encodeCursor(c: PhotoCursor): string {
  return btoa(JSON.stringify([c.takenAt, c.id]))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function decodeCursor(cursor: string): PhotoCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(atob(cursor.replaceAll("-", "+").replaceAll("_", "/")));
  } catch {
    throw invalid();
  }
  if (!Array.isArray(parsed) || parsed.length !== 2) throw invalid();
  const [takenAt, id] = parsed as unknown[];
  if (typeof id !== "string" || !UUID.test(id)) throw invalid();
  if (takenAt !== null && (typeof takenAt !== "string" || !isValidTakenAt(takenAt))) {
    throw invalid();
  }
  return { takenAt, id };
}

/**
 * La página pedida de `rows` (que trae uno de más para saber si hay siguiente), sin lo de recuerdos
 * `private` ajenos: ese no existe para esta persona. El cursor sigue al último de la página sin
 * filtrar, así que una página puede traer menos de `limit`.
 */
export function mediaPage<T extends PhotoCursor & { memoryId: string | null }>(
  rows: T[],
  limit: number,
  hidden: ReadonlySet<string>,
): { items: T[]; nextCursor: string | null } {
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.filter((m) => m.memoryId === null || !hidden.has(m.memoryId)),
    nextCursor:
      rows.length > limit && last ? encodeCursor({ takenAt: last.takenAt, id: last.id }) : null,
  };
}
