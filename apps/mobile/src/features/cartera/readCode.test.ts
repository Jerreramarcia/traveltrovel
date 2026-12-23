import { scanFromURLAsync } from "expo-camera";
import { readCodeFromImage } from "./readCode";

const scan = jest.mocked(scanFromURLAsync);
const found = (type: string, data: string) => [{ type, data, cornerPoints: [], bounds: undefined }];

beforeEach(() => {
  scan.mockReset();
});

describe("readCodeFromImage", () => {
  it("busca QR, Aztec y PDF417 en la imagen", async () => {
    scan.mockResolvedValue(found("qr", "ABC") as never);
    expect(await readCodeFromImage("file:///billete.jpg")).toEqual({ text: "ABC", format: "qr" });
    expect(scan).toHaveBeenCalledWith("file:///billete.jpg", ["qr", "aztec", "pdf417"]);
  });

  it("pasa el tipo del lector al formato del contrato", async () => {
    const cases: [string, string][] = [
      ["org.iso.QRCode", "qr"],
      ["aztec", "aztec"],
      ["org.iso.Aztec", "aztec"],
      ["pdf417", "pdf417"],
      ["org.iso.PDF417", "pdf417"],
      ["datamatrix", "other"],
    ];
    for (const [type, format] of cases) {
      scan.mockResolvedValueOnce(found(type, "X") as never);
      expect(await readCodeFromImage("file:///a.jpg")).toEqual({ text: "X", format });
    }
  });

  it("da null si no hay código, si el lector falla o si el texto no cabe", async () => {
    scan.mockResolvedValueOnce([]);
    expect(await readCodeFromImage("file:///a.jpg")).toBeNull();
    scan.mockRejectedValueOnce(new Error("no se pudo leer"));
    expect(await readCodeFromImage("file:///a.jpg")).toBeNull();
    scan.mockResolvedValueOnce(found("qr", "x".repeat(2001)) as never);
    expect(await readCodeFromImage("file:///a.jpg")).toBeNull();
  });
});
