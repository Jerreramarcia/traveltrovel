import type { KeyValueStore } from "./kvStore";

// Web (solo desarrollo y maqueta): sin SQLite. Almacén en memoria: nada sobrevive a recargar.
const data = new Map<string, string>();

export type { KeyValueStore } from "./kvStore";

export const kvStore: KeyValueStore = {
  getAllKeys: () => Promise.resolve([...data.keys()]),
  getItem: (key) => Promise.resolve(data.get(key) ?? null),
  setItem: (key, value) => {
    data.set(key, value);
    return Promise.resolve();
  },
  removeItem: (key) => {
    data.delete(key);
    return Promise.resolve();
  },
};
