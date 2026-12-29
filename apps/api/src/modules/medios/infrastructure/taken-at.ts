import { and, asc, gt, isNull, or, sql, type AnyColumn } from "drizzle-orm";
import type { PhotoCursor } from "../application/photo-repository.js";

// El orden de las listas de fotos y de vídeos: `takenAt` ascendente (sin fecha al final) y luego id.

/** Postgres devuelve `2027-03-11 09:15:00`; la API habla en `2027-03-11T09:15`. */
export const toTakenAt = (value: string | null) =>
  value === null ? null : `${value.slice(0, 10)}T${value.slice(11, 16)}`;

type Columns = { takenAt: AnyColumn; id: AnyColumn };

export const takenAtOrder = (t: Columns) => [sql`${t.takenAt} asc nulls last`, asc(t.id)];

/** Lo que va detrás de `after` en ese orden. */
export function afterCursor(t: Columns, after: PhotoCursor) {
  if (after.takenAt === null) return and(isNull(t.takenAt), gt(t.id, after.id));
  const at = sql`${after.takenAt}::timestamp`;
  return or(
    sql`${t.takenAt} > ${at}`,
    and(sql`${t.takenAt} = ${at}`, gt(t.id, after.id)),
    isNull(t.takenAt),
  );
}

/** Lo mismo para las implementaciones en memoria. */
export const byTakenAt = (a: PhotoCursor, b: PhotoCursor) => {
  if (a.takenAt !== b.takenAt) {
    if (a.takenAt === null) return 1;
    if (b.takenAt === null) return -1;
    return a.takenAt.localeCompare(b.takenAt);
  }
  return a.id.localeCompare(b.id);
};
