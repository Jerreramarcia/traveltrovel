// Fábrica de `jest.mock("expo-file-system", ...)`: un disco en memoria con `File`, `Directory` y
// `Paths`. Guarda rutas, no contenido. `File.downloadFileAsync` crea el fichero de destino; un test
// la cambia para simular un fallo (`jest.mocked(File.downloadFileAsync).mockRejectedValue(...)`).

type Part = string | { uri: string };

const join = (parts: Part[]): string => {
  const path = parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
  const [, scheme = "", rest = path] = /^([a-z]+:\/\/)(.*)$/.exec(path) ?? [];
  return scheme + rest.replace(/\/{2,}/g, "/").replace(/\/$/, "");
};

export function fileSystemMock() {
  const files = new Set<string>();
  const dirs = new Set<string>();

  class Directory {
    readonly uri: string;
    constructor(...parts: Part[]) {
      this.uri = join(parts);
    }
    get exists(): boolean {
      return dirs.has(this.uri);
    }
    get name(): string {
      return this.uri.slice(this.uri.lastIndexOf("/") + 1);
    }
    create(): void {
      // Siempre con las carpetas intermedias.
      let path = this.uri;
      while (path.includes("/") && !path.endsWith(":/")) {
        dirs.add(path);
        path = path.slice(0, path.lastIndexOf("/"));
      }
    }
    delete(): void {
      for (const file of [...files]) if (file.startsWith(`${this.uri}/`)) files.delete(file);
      for (const dir of [...dirs])
        if (dir === this.uri || dir.startsWith(`${this.uri}/`)) dirs.delete(dir);
    }
    list(): Directory[] {
      const prefix = `${this.uri}/`;
      return [...dirs]
        .filter((dir) => dir.startsWith(prefix) && !dir.slice(prefix.length).includes("/"))
        .map((dir) => new Directory(dir));
    }
  }

  const sizes = new Map<string, number>();

  class File {
    readonly uri: string;
    constructor(...parts: Part[]) {
      this.uri = join(parts);
    }
    get exists(): boolean {
      return files.has(this.uri);
    }
    get parentDirectory(): Directory {
      return new Directory(this.uri.slice(0, this.uri.lastIndexOf("/")));
    }
    get size(): number {
      return sizes.get(this.uri) ?? 0;
    }
    bytes(): Promise<Uint8Array> {
      return Promise.resolve(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
    }
    write(): Promise<void> {
      files.add(this.uri);
      return Promise.resolve();
    }
    upload(
      ...request: unknown[]
    ): Promise<{ status: number; body: string; headers: Record<string, string> }> {
      // No manda nada: un test lo espía para mirar la petición o hacerlo fallar.
      return Promise.resolve({ status: 204, body: String(request.length && ""), headers: {} });
    }
    create(): void {
      this.parentDirectory.create();
      files.add(this.uri);
    }
    /** Como el real: falla si el origen no está o si falta la carpeta de destino. */
    copy(destination: File): Promise<void> {
      if (!files.has(this.uri)) return Promise.reject(new Error("el origen no existe"));
      if (!destination.parentDirectory.exists) {
        return Promise.reject(new Error("falta la carpeta de destino"));
      }
      files.add(destination.uri);
      const size = sizes.get(this.uri);
      if (size !== undefined) sizes.set(destination.uri, size);
      return Promise.resolve();
    }
    delete(): void {
      files.delete(this.uri);
    }
    static downloadFileAsync = jest.fn((_url: string, destination: File) => {
      destination.create();
      return Promise.resolve(destination);
    });
  }

  return {
    __esModule: true,
    File,
    Directory,
    Paths: { document: new Directory("file:///document"), cache: new Directory("file:///cache") },
    /** Rutas de los ficheros que hay ahora en el disco falso. */
    /** Peso que dice tener un fichero. */
    __setSize: (uri: string, size: number) => sizes.set(uri, size),
    __files: () => [...files].sort(),
    __reset: () => {
      files.clear();
      dirs.clear();
      sizes.clear();
    },
  };
}
