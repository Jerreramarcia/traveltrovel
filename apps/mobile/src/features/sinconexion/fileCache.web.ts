import type { File } from "expo-file-system";

// Web (solo desarrollo y maqueta): no se guardan ficheros; se ven siempre desde la API.

export type Download = (target: File) => Promise<unknown>;

export const fileCache = {
  peek: (): string | null => null,
  get: (): Promise<string | null> => Promise.resolve(null),
  tripIds: (): string[] => [],
  clearTrip: (): void => undefined,
  planIds: (): string[] => [],
  clearPlan: (): void => undefined,
  clear: (): void => undefined,
};

export function downloadWithSession(): Download {
  return () => Promise.reject(new Error("sin ficheros en web"));
}
