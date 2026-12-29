import { addAccountDataCleaner, kvStore } from "../sinconexion";

// La `Idempotency-Key` de un «Usar este plan» del que aún no se ha visto el resultado, por cuenta,
// plan y elección (fecha o viaje y día). Se guarda en el móvil para que, si se pierde la respuesta
// y la persona sale y vuelve, repetir lo mismo lleve la misma clave y no se cree otro viaje.

/** Lo que el servidor recuerda una clave. */
const TTL_MS = 24 * 60 * 60 * 1000;

type Entry = { key: string; at: number };

const storageKey = (profileId: string) => `planUse.${profileId}.v1`;
const entryKey = (planId: string, choice: string) => `${planId} ${choice}`;

async function read(profileId: string): Promise<Record<string, Entry>> {
  try {
    const stored: unknown = JSON.parse((await kvStore.getItem(storageKey(profileId))) ?? "{}");
    if (typeof stored !== "object" || stored === null) return {};
    return Object.fromEntries(
      Object.entries(stored as Record<string, Partial<Entry>>).filter(
        (pair): pair is [string, Entry] =>
          typeof pair[1].key === "string" &&
          typeof pair[1].at === "number" &&
          Date.now() - pair[1].at < TTL_MS,
      ),
    );
  } catch {
    return {};
  }
}

// Sin poder escribir, queda la clave en memoria de la pantalla: se envía igual.
async function write(profileId: string, entries: Record<string, Entry>): Promise<void> {
  try {
    await kvStore.setItem(storageKey(profileId), JSON.stringify(entries));
  } catch {
    return;
  }
}

export async function readPendingUse(
  profileId: string,
  planId: string,
  choice: string,
): Promise<string | null> {
  return (await read(profileId))[entryKey(planId, choice)]?.key ?? null;
}

/** La elección del último envío de este plan que aún está pendiente. */
export async function readLatestPendingUse(
  profileId: string,
  planId: string,
): Promise<string | null> {
  const prefix = entryKey(planId, "");
  const mine = Object.keys(await read(profileId)).filter((id) => id.startsWith(prefix));
  return mine.at(-1)?.slice(prefix.length) ?? null;
}

export async function savePendingUse(
  profileId: string,
  planId: string,
  choice: string,
  key: string,
): Promise<void> {
  const entries = await read(profileId);
  const id = entryKey(planId, choice);
  const { [id]: previous, ...others } = entries;
  // Lo último enviado va al final: es lo que se restaura. La misma clave conserva su caducidad.
  const at = previous?.key === key ? previous.at : Date.now();
  await write(profileId, { ...others, [id]: { key, at } });
}

export async function clearPendingUse(
  profileId: string,
  planId: string,
  choice: string,
): Promise<void> {
  const entries = await read(profileId);
  const id = entryKey(planId, choice);
  await write(profileId, Object.fromEntries(Object.entries(entries).filter(([one]) => one !== id)));
}

/** Descarta todo lo pendiente de este plan: se empieza de nuevo. */
export async function clearAllPendingUse(profileId: string, planId: string): Promise<void> {
  const prefix = entryKey(planId, "");
  const entries = Object.entries(await read(profileId));
  await write(profileId, Object.fromEntries(entries.filter(([id]) => !id.startsWith(prefix))));
}

// Con la sesión caducada se conserva: la misma cuenta puede volver y repetir.
addAccountDataCleaner(async (profileId, reason) => {
  if (reason === "signOut") await kvStore.removeItem(storageKey(profileId));
});
