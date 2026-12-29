import Storage from "expo-sqlite/kv-store";

/** Almacén clave-valor del móvil (SQLite), con la forma de AsyncStorage. */
export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
};

export const kvStore: KeyValueStore = Storage;
