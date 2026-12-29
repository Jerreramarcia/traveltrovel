import type { FileStorage } from "./file-storage.js";

/** `FileStorage` en memoria, para los tests. */
export class InMemoryFileStorage implements FileStorage {
  private readonly files = new Map<string, { body: ArrayBuffer; contentType: string }>();

  put(key: string, body: ArrayBuffer, meta: { contentType: string; size: number }): Promise<void> {
    this.files.set(key, { body: body.slice(0), contentType: meta.contentType });
    return Promise.resolve();
  }

  get(key: string, range?: { offset: number; length?: number }) {
    const file = this.files.get(key);
    if (!file) return Promise.resolve(null);
    const size = file.body.byteLength;
    const offset = range?.offset ?? 0;
    const length = Math.max(0, Math.min(range?.length ?? size - offset, size - offset));
    return Promise.resolve({
      body: new Response(file.body.slice(offset, offset + length)).body as ReadableStream,
      contentType: file.contentType,
      size,
      ...(range ? { range: { offset, length } } : {}),
    });
  }

  copy(fromKey: string, toKey: string): Promise<void> {
    const file = this.files.get(fromKey);
    if (!file) return Promise.reject(new Error("No existe el fichero que se copia"));
    this.files.set(toKey, { body: file.body.slice(0), contentType: file.contentType });
    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.files.delete(key);
    return Promise.resolve();
  }

  deletePrefix(prefix: string): Promise<void> {
    for (const key of [...this.files.keys()]) if (key.startsWith(prefix)) this.files.delete(key);
    return Promise.resolve();
  }

  /** Claves guardadas, ordenadas; solo para tests. */
  keys(): string[] {
    return [...this.files.keys()].sort();
  }
}
