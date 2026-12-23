import type { FileStorage } from "./file-storage.js";

/** `FileStorage` en memoria, para los tests. */
export class InMemoryFileStorage implements FileStorage {
  private readonly files = new Map<string, { body: ArrayBuffer; contentType: string }>();

  put(key: string, body: ArrayBuffer, meta: { contentType: string; size: number }): Promise<void> {
    this.files.set(key, { body: body.slice(0), contentType: meta.contentType });
    return Promise.resolve();
  }

  get(key: string) {
    const file = this.files.get(key);
    if (!file) return Promise.resolve(null);
    return Promise.resolve({
      body: new Response(file.body.slice(0)).body as ReadableStream,
      contentType: file.contentType,
      size: file.body.byteLength,
    });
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
