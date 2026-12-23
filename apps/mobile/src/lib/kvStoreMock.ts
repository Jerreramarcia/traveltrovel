// Fábrica de `jest.mock("expo-sqlite/kv-store", ...)`: el almacén clave-valor en memoria. Los tests
// lo leen y lo siembran con la misma API (`Storage.getItem`, `Storage.setItem`…).

export function kvStoreMock() {
  const data = new Map<string, string>();
  const storage = {
    getItem: jest.fn((key: string) => Promise.resolve(data.get(key) ?? null)),
    setItem: jest.fn((key: string, value: string) => {
      data.set(key, value);
      return Promise.resolve();
    }),
    removeItem: jest.fn((key: string) => {
      data.delete(key);
      return Promise.resolve();
    }),
    getAllKeys: jest.fn(() => Promise.resolve([...data.keys()])),
    clear: jest.fn(() => {
      data.clear();
      return Promise.resolve();
    }),
  };
  return { __esModule: true, default: storage, Storage: storage, AsyncStorage: storage };
}
