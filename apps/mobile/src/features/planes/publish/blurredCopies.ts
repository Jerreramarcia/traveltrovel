import { useEffect, useState } from "react";
import { kvStore } from "../../sinconexion";

// Qué fotos del viaje tienen ya una copia difuminada en el borrador. La API no lo guarda (la
// difuminada es una foto nueva del plan), así que se apunta en el móvil: sin esto la original
// saldría como una sin elegir más y bastaría un toque para publicarla sin difuminar.

/** Id de la foto del viaje y el de su copia difuminada. */
export type BlurredCopies = Record<string, string>;

const key = (planId: string) => `plan-blurred:${planId}`;

export async function readBlurredCopies(planId: string): Promise<BlurredCopies> {
  try {
    return JSON.parse((await kvStore.getItem(key(planId))) ?? "{}") as BlurredCopies;
  } catch {
    return {};
  }
}

/** `mediaId` (la original, o una copia anterior que se vuelve a difuminar) tiene ahora `copyId`. */
export async function recordBlurredCopy(
  planId: string,
  mediaId: string,
  copyId: string,
): Promise<void> {
  const copies = await readBlurredCopies(planId);
  const originals = Object.keys(copies).filter((id) => copies[id] === mediaId);
  for (const id of originals.length > 0 ? originals : [mediaId]) copies[id] = copyId;
  await kvStore.setItem(key(planId), JSON.stringify(copies));
}

/** `null` mientras se lee. */
export function useBlurredCopies(planId: string): BlurredCopies | null {
  const [copies, setCopies] = useState<BlurredCopies | null>(null);
  useEffect(() => {
    let alive = true;
    void readBlurredCopies(planId).then((read) => {
      if (alive) setCopies(read);
    });
    return () => {
      alive = false;
    };
  }, [planId]);
  return copies;
}
