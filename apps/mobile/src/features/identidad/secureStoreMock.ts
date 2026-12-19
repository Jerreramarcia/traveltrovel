/** Fábrica de `jest.mock("expo-secure-store", ...)`: un almacén en memoria. */
export function secureStoreMock() {
  const data = new Map<string, string>();
  return {
    getItemAsync: jest.fn((k: string) => Promise.resolve(data.get(k) ?? null)),
    setItemAsync: jest.fn((k: string, v: string) => {
      data.set(k, v);
      return Promise.resolve();
    }),
    deleteItemAsync: jest.fn((k: string) => {
      data.delete(k);
      return Promise.resolve();
    }),
  };
}
