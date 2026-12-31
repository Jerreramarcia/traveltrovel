import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Draft, DraftUpdate } from "./api";
import { fingerprint } from "./draftCopy";
import { useDraftSave, useUnsaved } from "./hooks";

const DELAY = 2000;

export type AutosaveState = "saved" | "saving" | "failed";

/** Lo que las pantallas del asistente cambian mientras se escribe (el paso lo mueve «Continuar»). */
const edited = (draft: Draft) => ({
  details: draft.details,
  itinerary: draft.itinerary,
  selection: draft.selection,
  summaryTouched: draft.summaryTouched,
  categoriesTouched: draft.categoriesTouched,
  badgeRequested: draft.badgeRequested,
});

type Name = keyof ReturnType<typeof edited>;

const pick = (draft: Draft, names: Iterable<Name>): Partial<DraftUpdate> =>
  Object.fromEntries(Array.from(names, (name) => [name, draft[name]]));

/**
 * Guarda solo el borrador tal como está en pantalla (`draft`): 2 s después del último cambio, al
 * salir la app de primer plano y, si quedaba algo, al salir de la pantalla. Cada cambio deja además
 * la copia en el móvil. Manda únicamente lo que esta pantalla ha cambiado, con su valor de ahora.
 */
export function useDraftAutosave(
  planId: string,
  draft: Draft,
): { state: AutosaveState; retry: () => void; hold: () => void } {
  const { save, keep, cached } = useDraftSave(planId);
  const unsaved = useUnsaved(planId);
  const [sending, setSending] = useState(0);
  const key = JSON.stringify(edited(draft));
  const seen = useRef(key);
  const before = useRef(edited(draft));
  // Lo cambiado aquí que aún no se sabe guardado. No se compara con la caché al mandar: con un
  // `PUT` en vuelo, deshacer un cambio deja la pantalla igual que la caché.
  const mine = useRef(new Set<Name>());
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ draft, key, save, keep, cached });
  useEffect(() => {
    latest.current = { draft, key, save, keep, cached };
  });

  const stopTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    dirty.current = false;
  }, []);

  const hold = useCallback(() => {
    stopTimer();
    mine.current.clear();
  }, [stopTimer]);

  const send = useCallback(
    async (always = false) => {
      stopTimer();
      const names = [...mine.current];
      if (!always && names.length === 0) return;
      const sentKey = latest.current.key;
      setSending((count) => count + 1);
      const result = await latest.current.save(pick(latest.current.draft, names), {
        onlyIfChanged: !always,
      });
      // Otro dispositivo guardó después (412): manda lo recargado, no se reintenta.
      if (!result.ok && result.status === 412) mine.current.clear();
      // Lo que no llegó se vuelve a intentar al salir.
      else if (!result.ok) dirty.current = true;
      else if (latest.current.key === sentKey) mine.current.clear();
      setSending((count) => count - 1);
    },
    [stopTimer],
  );

  useEffect(() => {
    if (seen.current === key) return;
    seen.current = key;
    const now = edited(latest.current.draft);
    const current = latest.current.cached();
    for (const name of Object.keys(now) as Name[]) {
      // Lo que cambia porque ha cambiado la caché no es de esta pantalla.
      if (
        fingerprint(now[name]) !== fingerprint(before.current[name]) &&
        fingerprint(now[name]) !== fingerprint(current?.[name])
      ) {
        mine.current.add(name);
      }
    }
    before.current = now;
    if (mine.current.size === 0) return;
    void latest.current.keep(pick(latest.current.draft, mine.current));
    if (timer.current !== null) clearTimeout(timer.current);
    dirty.current = true;
    timer.current = setTimeout(() => void send(), DELAY);
  }, [key, send]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" && dirty.current) void send();
    });
    return () => {
      subscription.remove();
      if (dirty.current) void send();
    };
  }, [send]);

  return {
    state: sending > 0 ? "saving" : unsaved ? "failed" : "saved",
    retry: () => void send(true),
    hold,
  };
}
