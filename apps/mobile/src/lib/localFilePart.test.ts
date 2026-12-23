import { localFilePart } from "./localFilePart";

const mockBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

jest.mock("expo-file-system", () => ({
  File: class {
    mockUri: string;
    constructor(mockUri: string) {
      this.mockUri = mockUri;
    }
    bytes() {
      return Promise.resolve(
        this.mockUri === "file:///cache/foto.jpg" ? mockBytes : new Uint8Array(),
      );
    }
  },
}));

describe("localFilePart", () => {
  it("carries the name and type the server reads, and the file's bytes", async () => {
    const part = localFilePart({
      uri: "file:///cache/foto.jpg",
      name: "abc.jpg",
      type: "image/jpeg",
    }) as unknown as { name: string; type: string; bytes: () => Promise<Uint8Array> };
    expect(part.name).toBe("abc.jpg");
    expect(part.type).toBe("image/jpeg");
    await expect(part.bytes()).resolves.toBe(mockBytes);
  });
});
