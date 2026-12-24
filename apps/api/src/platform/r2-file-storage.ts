import type { FileStorage } from "./file-storage.js";

/** Lo que se usa de `R2Bucket` (el proyecto no tiene `@cloudflare/workers-types`). */
export type R2BucketLike = {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
  get(
    key: string,
    options?: { range?: { offset: number; length?: number } },
  ): Promise<{
    body: ReadableStream;
    /** Tamaño del objeto entero, también con rango. */
    size: number;
    range?: { offset?: number; length?: number };
    httpMetadata?: { contentType?: string };
  } | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options: { prefix?: string; cursor?: string; limit?: number }): Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
};

/** Páginas de 1.000: el máximo de `list` y de `delete` por lote en R2. */
const PAGE_SIZE = 1000;

export class R2FileStorage implements FileStorage {
  constructor(private readonly bucket: R2BucketLike) {}

  async put(
    key: string,
    body: ArrayBuffer,
    meta: { contentType: string; size: number },
  ): Promise<void> {
    await this.bucket.put(key, body, { httpMetadata: { contentType: meta.contentType } });
  }

  async get(key: string, range?: { offset: number; length?: number }) {
    const object = await this.bucket.get(key, range ? { range } : undefined);
    if (!object) return null;
    return {
      body: object.body,
      contentType: object.httpMetadata?.contentType ?? "application/octet-stream",
      size: object.size,
      ...(range
        ? {
            range: {
              offset: object.range?.offset ?? range.offset,
              length: object.range?.length ?? Math.max(0, object.size - range.offset),
            },
          }
        : {}),
    };
  }

  /** `get` + `put` con el cuerpo en streaming: el fichero no pasa entero por la memoria. */
  async copy(fromKey: string, toKey: string): Promise<void> {
    const source = await this.bucket.get(fromKey);
    if (!source) throw new Error("No existe el fichero que se copia");
    await this.bucket.put(toKey, source.body, {
      httpMetadata: { contentType: source.httpMetadata?.contentType ?? "application/octet-stream" },
    });
  }

  async delete(key: string): Promise<void> {
    await this.bucket.delete(key);
  }

  async deletePrefix(prefix: string): Promise<void> {
    let cursor: string | undefined;
    do {
      const page = await this.bucket.list({
        prefix,
        limit: PAGE_SIZE,
        ...(cursor ? { cursor } : {}),
      });
      if (page.objects.length > 0) await this.bucket.delete(page.objects.map((o) => o.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
}
