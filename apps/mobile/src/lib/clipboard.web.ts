// Web (solo desarrollo y maqueta): leer el portapapeles no se usa y devuelve vacío; copiar usa
// el del navegador si lo hay.
export function getStringAsync(): Promise<string> {
  return Promise.resolve("");
}

type WebClipboard = { writeText(text: string): Promise<void> };

export async function setStringAsync(text: string): Promise<boolean> {
  const { navigator } = globalThis as { navigator?: { clipboard?: WebClipboard } };
  try {
    await navigator?.clipboard?.writeText(text);
    return navigator?.clipboard !== undefined;
  } catch {
    return false;
  }
}
