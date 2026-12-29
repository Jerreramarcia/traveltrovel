import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "../../identidad";
import { addAccountDataCleaner, kvStore } from "../../sinconexion";
import type { Draft, DraftStop, MyPlan } from "../publish/api";

type Reason = NonNullable<MyPlan["rejection"]>["reasons"][number];

/** Dónde se arregla un punto. */
export type FixTarget =
  | { kind: "stop"; stopId: string }
  | { kind: "album"; stopId: string }
  | { kind: "details" }
  | { kind: "stops" };

export type FixPoint = {
  key: string;
  reason: Reason["reason"];
  /** La parada del punto, con su día; sin ella, es del plan entero. */
  place?: { day: number; name: string };
  /** El número de la foto marcada dentro de su motivo. */
  number?: number;
  /** `null`: la parada ya no está. */
  target: FixTarget | null;
  /** No se sabe si está arreglado: lo dice la persona («Lo he revisado»). */
  review: boolean;
};

/**
 * Los puntos de un rechazo: uno por parada o foto marcada, y uno general si el motivo no marca
 * nada que siga en el borrador. Los ya hechos cuya parada se ha quitado se conservan.
 */
export function fixPoints(
  reasons: readonly Reason[],
  draft: Draft,
  done: ReadonlySet<string>,
): FixPoint[] {
  const places = new Map<string, { stop: DraftStop; day: number }>(
    draft.itinerary.flatMap((day) =>
      day.stops.map((stop) => [stop.id, { stop, day: day.day }] as const),
    ),
  );
  const placeOf = (stopId: string | undefined) => {
    const found = places.get(stopId ?? "");
    return found === undefined ? {} : { place: { day: found.day, name: found.stop.name } };
  };

  return reasons.flatMap((item): FixPoint[] => {
    const { reason } = item;
    const review = reason === "copied_content" || reason === "other";
    const named = item.stopIds ?? [];
    const existing = named.filter((id) => places.has(id));
    const stopPoint = (stopId: string): FixPoint => ({
      key: `${reason}:stop:${stopId}`,
      reason,
      ...placeOf(stopId),
      target: { kind: reason === "photos_not_own" ? "album" : "stop", stopId },
      review,
    });
    const removed = named
      .filter((id) => !places.has(id) && done.has(`${reason}:stop:${id}`))
      .map((id): FixPoint => ({ key: `${reason}:stop:${id}`, reason, target: null, review }));

    const photos = (item.mediaIds ?? []).map((mediaId, index): FixPoint => {
      // La parada la dice el motivo o lo elegido en el borrador; si el motivo señala una sola, esa.
      const stopId = [
        item.media?.find((one) => one.mediaId === mediaId)?.stopId,
        draft.selection.find((one) => one.source.mediaId === mediaId)?.stopId,
        existing.length === 1 ? existing[0] : undefined,
      ].find((id) => typeof id === "string" && places.has(id));
      return {
        key: `${reason}:media:${mediaId}`,
        reason,
        ...placeOf(stopId ?? undefined),
        number: index + 1,
        target: typeof stopId === "string" ? { kind: "album", stopId } : { kind: "stops" },
        review,
      };
    });
    // En las fotos ajenas las paradas solo dicen dónde está cada foto.
    if (reason === "photos_not_own" && photos.length > 0) return photos;

    const points = [...existing.map(stopPoint), ...removed, ...photos];
    if (points.length > 0) return points;

    if (reason === "missing_prices") {
      const unpriced = [...places.values()].filter(({ stop }) => stop.priceLevel === null);
      if (unpriced.length > 0) return unpriced.map(({ stop }) => stopPoint(stop.id));
    }
    const general = reason === "missing_prices" || reason === "photos_not_own";
    return [
      { key: `${reason}:all`, reason, target: { kind: general ? "stops" : "details" }, review },
    ];
  });
}

export const fixKey = (profileId: string, planId: string, version: number) =>
  `fix.${profileId}.${planId}.${String(version)}.v1`;

/** Lo guardado del rechazo de `at`; lo de otro rechazo de la misma versión no cuenta. */
async function readDone(key: string, at: string): Promise<string[]> {
  try {
    const value = JSON.parse((await kvStore.getItem(key)) ?? "{}") as {
      at?: unknown;
      done?: unknown;
    };
    return value.at === at && Array.isArray(value.done)
      ? value.done.filter((one) => typeof one === "string")
      : [];
  } catch {
    return [];
  }
}

/**
 * Lo que ya está hecho de la corrección de una versión rechazada, guardado en el móvil. `at` es el
 * momento del rechazo: al reenviar no cambia la versión, así que distingue uno del siguiente.
 */
export function useFixProgress(planId: string, version: number, at: string) {
  const { session } = useSession();
  const key = fixKey(session?.user.id ?? "guest", planId, version);
  const [done, setDone] = useState<Set<string>>(() => new Set());
  // Las escrituras, de una en una: cada una parte de lo que dejó la anterior.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const change = useCallback(
    (update: (points: Set<string>) => void) => {
      queue.current = queue.current.then(async () => {
        const next = new Set(await readDone(key, at));
        update(next);
        setDone(next);
        try {
          await kvStore.setItem(key, JSON.stringify({ at, done: [...next] }));
        } catch {
          // Sin guardar: se ve hecho mientras la pantalla siga abierta.
        }
      });
    },
    [key, at],
  );
  useEffect(() => {
    change(() => undefined);
  }, [change]);

  const reviewed = useCallback(
    (point: string, value: boolean) => {
      change((points) => {
        if (value) points.add(point);
        else points.delete(point);
      });
    },
    [change],
  );
  const mark = useCallback(
    (point: string) => {
      reviewed(point, true);
    },
    [reviewed],
  );
  /** Al reenviar: el rechazo siguiente empieza de cero. */
  const forget = useCallback(async () => {
    await queue.current;
    try {
      await kvStore.removeItem(key);
    } catch {
      // Se queda.
    }
  }, [key]);

  return { done, mark, reviewed, forget };
}

/** Al cerrar la sesión la persona, su progreso se borra. */
addAccountDataCleaner(async (profileId, reason) => {
  if (reason !== "signOut") return;
  const mine = (await kvStore.getAllKeys()).filter((key) => key.startsWith(`fix.${profileId}.`));
  await Promise.all(mine.map((key) => kvStore.removeItem(key)));
});
