import { addAccountDataCleaner, kvStore } from "../sinconexion";

// El último viaje y día elegidos en «Añadir a mi día», por cuenta, para proponerlos la próxima vez.

export type LastTarget = { tripId: string; dayNumber: number };

const key = (profileId: string) => `planTarget.${profileId}.v1`;

export async function readLastTarget(profileId: string): Promise<LastTarget | null> {
  try {
    const stored: unknown = JSON.parse((await kvStore.getItem(key(profileId))) ?? "null");
    if (typeof stored !== "object" || stored === null) return null;
    const { tripId, dayNumber } = stored as Partial<LastTarget>;
    return typeof tripId === "string" && typeof dayNumber === "number"
      ? { tripId, dayNumber }
      : null;
  } catch {
    // Sin poder leerlo, no se propone nada.
    return null;
  }
}

export async function saveLastTarget(profileId: string, target: LastTarget): Promise<void> {
  try {
    await kvStore.setItem(key(profileId), JSON.stringify(target));
  } catch {
    // Es una comodidad: si no se puede escribir, la parada ya está añadida igual.
  }
}

addAccountDataCleaner(async (profileId) => {
  await kvStore.removeItem(key(profileId));
});
