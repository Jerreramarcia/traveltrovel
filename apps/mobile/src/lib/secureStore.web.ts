// Web (solo desarrollo y maqueta): `expo-secure-store` no existe en el navegador. Almacén en memoria.
const data = new Map<string, string>();

export function getItemAsync(key: string): Promise<string | null> {
  return Promise.resolve(data.get(key) ?? null);
}

export function setItemAsync(key: string, value: string): Promise<void> {
  data.set(key, value);
  return Promise.resolve();
}

export function deleteItemAsync(key: string): Promise<void> {
  data.delete(key);
  return Promise.resolve();
}

/** Precarga valores (p. ej. una sesión de ejemplo en la maqueta). */
export function seedSecureStore(entries: Record<string, string>): void {
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
}
