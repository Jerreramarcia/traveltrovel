import { addAccountDataCleaner, kvStore } from "../../sinconexion";
import type { Draft, DraftUpdate } from "./api";

// Copia local del borrador (spec §5, bloque 2): se escribe antes de cada `PUT` y se borra cuando
// llega, así que solo queda si el guardado no terminó (sin red, fallo o la app cerrada). El
// borrador no lleva fecha: la copia recuerda de qué borrador del servidor salió, y es más nueva
// mientras el servidor siga igual. Si ha cambiado, manda el servidor.

export type DraftCopy = { base: string; next: DraftUpdate };

export const draftCopyKey = (profileId: string, planId: string) =>
  `draft.${profileId}.${planId}.v1`;

/** Lo que se manda al guardar un borrador. */
export const updateOf = (draft: Draft): DraftUpdate => ({
  step: draft.step,
  details: draft.details,
  itinerary: draft.itinerary,
  selection: draft.selection,
  peopleConfirmed: draft.peopleConfirmed,
  // Solo si están: así una copia guardada antes de que existieran sigue casando con el servidor.
  ...(draft.summaryTouched === true ? { summaryTouched: true } : {}),
  ...(draft.categoriesTouched === true ? { categoriesTouched: true } : {}),
  // La insignia va siempre que se sepa, también quitada: si no llegara, el servidor conservaría
  // la de antes, y un guardado hecho mientras otro vuela la traería de vuelta.
  ...(typeof draft.badgeRequested === "boolean" ? { badgeRequested: draft.badgeRequested } : {}),
});

/**
 * Las huellas con las que casa la copia de `draft`: la suya y, con la insignia sin pedir, la de
 * una copia guardada antes de que existiera (que no la lleva).
 */
export function basesOf(draft: Draft): string[] {
  const update = updateOf(draft);
  if (update.badgeRequested !== false) return [fingerprint(update)];
  const before: DraftUpdate = { ...update };
  delete before.badgeRequested;
  return [fingerprint(update), fingerprint(before)];
}

/** Texto comparable de un valor: con las claves ordenadas. */
export const fingerprint = (value: unknown): string =>
  JSON.stringify(value, (_key, one: unknown) =>
    one !== null && typeof one === "object" && !Array.isArray(one)
      ? Object.fromEntries(Object.entries(one).sort(([a], [b]) => (a < b ? -1 : 1)))
      : one,
  );

/**
 * Lo que la copia tiene sin guardar sobre `server`, o `null` si el servidor ya cambió por otro
 * lado. `server` puede ser también la propia copia ya puesta en la caché.
 */
export function pendingOf(copy: DraftCopy | null, server: Draft): DraftUpdate | null {
  if (copy === null) return null;
  const current = fingerprint(updateOf(server));
  return basesOf(server).includes(copy.base) || current === fingerprint(copy.next)
    ? copy.next
    : null;
}

// El almacén puede fallar (disco lleno): sin copia se guarda igual.

export async function readDraftCopy(profileId: string, planId: string): Promise<DraftCopy | null> {
  try {
    const raw = await kvStore.getItem(draftCopyKey(profileId, planId));
    if (raw === null) return null;
    const value = JSON.parse(raw) as Partial<DraftCopy>;
    return typeof value.base === "string" && value.next !== undefined
      ? { base: value.base, next: value.next }
      : null;
  } catch {
    return null;
  }
}

export async function putDraftCopy(profileId: string, planId: string, copy: DraftCopy) {
  try {
    await kvStore.setItem(draftCopyKey(profileId, planId), JSON.stringify(copy));
  } catch {
    // Sin copia.
  }
}

/** Deja `next` como copia de lo que hay sin guardar sobre `server`. */
export const writeDraftCopy = (
  profileId: string,
  planId: string,
  server: DraftUpdate,
  next: DraftUpdate,
) => putDraftCopy(profileId, planId, { base: fingerprint(server), next });

export async function removeDraftCopy(profileId: string, planId: string) {
  try {
    await kvStore.removeItem(draftCopyKey(profileId, planId));
  } catch {
    // Se queda: al abrir se compara con el servidor.
  }
}

/** Al cerrar la sesión la persona, sus copias se borran; si caducó, se quedan para su vuelta. */
addAccountDataCleaner(async (profileId, reason) => {
  if (reason !== "signOut") return;
  const mine = (await kvStore.getAllKeys()).filter((key) => key.startsWith(`draft.${profileId}.`));
  await Promise.all(mine.map((key) => kvStore.removeItem(key)));
});
