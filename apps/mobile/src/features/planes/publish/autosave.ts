import { useCallback, useEffect, useRef, useState } from "react";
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
});

/**
 * Guarda solo el borrador tal como está en pantalla (`draft`): 2 s después del último cambio y,
 * si quedaba algo, al salir. Manda únicamente lo que difiere de lo guardado.
 */
export function useDraftAutosave(
  planId: string,
  draft: Draft,
): { state: AutosaveState; retry: () => void; hold: () => void } {
  const { save, cached } = useDraftSave(planId);
  const unsaved = useUnsaved(planId);
  const [sending, setSending] = useState(0);
  const key = JSON.stringify(edited(draft));
  const seen = useRef(key);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ draft, save, cached });
  useEffect(() => {
    latest.current = { draft, save, cached };
  });

  const hold = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    dirty.current = false;
  }, []);

  const send = useCallback(
    async (always = false) => {
      hold();
      const current = latest.current.cached();
      if (current === undefined) return;
      const patch = Object.fromEntries(
        Object.entries(edited(latest.current.draft)).filter(
          ([name, value]) =>
            fingerprint(value) !== fingerprint(current[name as keyof ReturnType<typeof edited>]),
        ),
      ) as Partial<DraftUpdate>;
      if (!always && Object.keys(patch).length === 0) return;
      setSending((count) => count + 1);
      const result = await latest.current.save(patch);
      // Lo que no llegó se vuelve a intentar al salir.
      if (!result.ok) dirty.current = true;
      setSending((count) => count - 1);
    },
    [hold],
  );

  useEffect(() => {
    if (seen.current === key) return;
    seen.current = key;
    if (timer.current !== null) clearTimeout(timer.current);
    dirty.current = true;
    timer.current = setTimeout(() => void send(), DELAY);
  }, [key, send]);

  useEffect(
    () => () => {
      if (dirty.current) void send();
    },
    [send],
  );

  return {
    state: sending > 0 ? "saving" : unsaved ? "failed" : "saved",
    retry: () => void send(true),
    hold,
  };
}
