import { useState } from "react";
import { type Item, itemsOf, withStopItems } from "./album";
import type { Draft } from "./api";
import { useDraftAutosave } from "./autosave";
import type { SaveFailure } from "./hooks";
import type { DraftTools } from "./parts";

const renumber = (items: Item[]) => items.map((item, position) => ({ ...item, position }));

/**
 * Lo elegido de una parada mientras se edita: se guarda solo, al pulsar el botón, antes de ir a
 * otra pantalla y al salir. Si el borrador cambia por otro lado (la pantalla de personas), manda él.
 */
export function useStopSelection(draft: Draft, tools: DraftTools, stopId: string) {
  const savedOf = (from: Draft) => renumber(itemsOf(from.selection, stopId));
  const saved = savedOf(draft);
  const key = JSON.stringify(saved);
  const [state, setState] = useState({ key, items: saved });
  if (state.key !== key) setState({ key, items: saved });
  const items = state.key === key ? state.items : saved;

  const patch = (next: Item[]) => (current: Draft) => ({
    selection: withStopItems(current.selection, stopId, next),
  });
  const changed = (next: Item[]) =>
    JSON.stringify(renumber(next)) !== JSON.stringify(savedOf(tools.cached() ?? draft));

  const autosave = useDraftAutosave(
    draft.planId,
    changed(items) ? { ...draft, ...patch(items)(draft) } : draft,
  );

  return {
    items,
    autosave,
    setItems: (next: Item[]) => {
      setState({ key, items: renumber(next) });
    },
    /** Guarda `next` (o lo que hay). `null` si ya estaba guardado y ha ido bien; si no, el fallo. */
    persist: async (next: Item[] = items): Promise<SaveFailure | null> => {
      // Tras un fallo la caché ya lleva lo pendiente: aún hay que mandarlo.
      if (!changed(next) && !tools.unsaved()) return null;
      const result = await tools.save(patch(next));
      return result.ok ? null : result;
    },
  };
}
