import { inspectJpegMetadata } from "@app/shared";
import { jpegAndroid, jpegIos, jpegIosStripped, jpegIptc, jpegXmp } from "@app/shared/testing";
import type { ImagePickerAsset } from "expo-image-picker";
import { preparePhoto } from "./preparePhoto";

type Mock = { saveAsync: jest.Mock; context: { resize: jest.Mock; rotate: jest.Mock } };
const { saveAsync, context } = jest.requireMock<{ __mock: Mock }>("expo-image-manipulator").__mock;
const { manipulate } = jest.requireMock<{ ImageManipulator: { manipulate: jest.Mock } }>(
  "expo-image-manipulator",
).ImageManipulator;

// Tamaño y bytes de cada fichero recodificado, por su `uri` (por defecto, lo que escribe Android),
// y lo que se vuelve a escribir en cada uno.
const mockSizes = new Map<string, number>();
const mockBytes = new Map<string, Uint8Array>();
const mockWritten = new Map<string, Uint8Array>();
jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation((uri: string) => ({
    size: mockSizes.get(uri) ?? 0,
    bytes: () =>
      Promise.resolve(
        mockBytes.get(uri) ??
          jest
            .requireActual<typeof import("@app/shared/testing")>("@app/shared/testing")
            .jpegAndroid(),
      ),
    write: (content: Uint8Array) => {
      mockWritten.set(uri, content);
      return Promise.resolve();
    },
  })),
}));

const asset = (width: number, height: number) =>
  ({ uri: "file:///original.jpg", width, height, exif: { GPSLatitude: 35 } }) as ImagePickerAsset;
const saved = (uri: string, width: number, height: number) => ({ uri, width, height });

beforeEach(() => {
  jest.clearAllMocks();
  mockSizes.clear();
  mockBytes.clear();
  mockWritten.clear();
});

describe("preparePhoto", () => {
  it("re-encodes the photo at 2048 px and JPEG 0,8, and the thumbnail at 400 px", async () => {
    saveAsync
      .mockResolvedValueOnce(saved("file:///grande.jpg", 2048, 1536))
      .mockResolvedValueOnce(saved("file:///mini.jpg", 400, 300));
    mockSizes.set("file:///grande.jpg", 600_000).set("file:///mini.jpg", 40_000);
    const result = await preparePhoto(asset(4032, 3024));
    expect(context.resize).toHaveBeenNthCalledWith(1, { width: 2048 });
    expect(context.resize).toHaveBeenNthCalledWith(2, { width: 400 });
    expect(saveAsync).toHaveBeenNthCalledWith(1, { format: "jpeg", compress: 0.8 });
    // La miniatura sale de la grande, ya sin metadatos.
    expect(manipulate).toHaveBeenNthCalledWith(1, "file:///original.jpg");
    expect(manipulate).toHaveBeenNthCalledWith(2, "file:///grande.jpg");
    expect(result).toEqual({
      image: { uri: "file:///grande.jpg", width: 2048, height: 1536 },
      thumb: { uri: "file:///mini.jpg" },
    });
  });

  it("a portrait photo is limited by its height", async () => {
    saveAsync
      .mockResolvedValueOnce(saved("file:///grande.jpg", 1536, 2048))
      .mockResolvedValueOnce(saved("file:///mini.jpg", 300, 400));
    await preparePhoto(asset(3024, 4032));
    expect(context.resize).toHaveBeenNthCalledWith(1, { height: 2048 });
    expect(context.resize).toHaveBeenNthCalledWith(2, { height: 400 });
  });

  it("never enlarges a small photo, but re-encodes it anyway (that strips the metadata)", async () => {
    saveAsync
      .mockResolvedValueOnce(saved("file:///grande.jpg", 1200, 900))
      .mockResolvedValueOnce(saved("file:///mini.jpg", 400, 300));
    const result = await preparePhoto(asset(1200, 900));
    expect(context.resize).toHaveBeenCalledTimes(1);
    expect(context.resize).toHaveBeenCalledWith({ width: 400 });
    // Sin reducir, se redibuja igualmente: la orientación queda en los píxeles antes de quitar el Exif.
    expect(context.rotate).toHaveBeenCalledTimes(1);
    expect(context.rotate).toHaveBeenCalledWith(0);
    expect(result.image.uri).toBe("file:///grande.jpg");
  });

  it("over 1 MB it repeats the photo at 0,6", async () => {
    saveAsync
      .mockResolvedValueOnce(saved("file:///grande-08.jpg", 2048, 1536))
      .mockResolvedValueOnce(saved("file:///grande-06.jpg", 2048, 1536))
      .mockResolvedValueOnce(saved("file:///mini.jpg", 400, 300));
    mockSizes.set("file:///grande-08.jpg", 1_048_577).set("file:///grande-06.jpg", 1_048_576);
    const result = await preparePhoto(asset(4032, 3024));
    expect(saveAsync).toHaveBeenNthCalledWith(2, { format: "jpeg", compress: 0.6 });
    expect(result.image.uri).toBe("file:///grande-06.jpg");
    expect(manipulate).toHaveBeenNthCalledWith(3, "file:///grande-06.jpg");
  });

  it("fails when it is still over 1 MB at 0,6", async () => {
    saveAsync.mockResolvedValue(saved("file:///enorme.jpg", 2048, 1536));
    mockSizes.set("file:///enorme.jpg", 2_000_000);
    await expect(preparePhoto(asset(4032, 3024))).rejects.toThrow("PHOTO_TOO_LARGE");
  });

  it("iOS: strips the APP1 Exif of the photo and of the thumbnail, keeping JFIF and the ICC profile", async () => {
    saveAsync
      .mockResolvedValueOnce(saved("file:///grande.jpg", 2048, 1536))
      .mockResolvedValueOnce(saved("file:///mini.jpg", 400, 300));
    // Lo que escribe `UIImage.jpegData` en iOS: JFIF, APP1 Exif y APP2 ICC.
    mockBytes.set("file:///grande.jpg", jpegIos()).set("file:///mini.jpg", jpegIos());
    expect(inspectJpegMetadata(jpegIos())).toBe("exif");
    await preparePhoto(asset(4032, 3024));
    expect(mockWritten.get("file:///grande.jpg")).toEqual(jpegIosStripped());
    expect(mockWritten.get("file:///mini.jpg")).toEqual(jpegIosStripped());
    // La misma comprobación que hace el servidor.
    for (const bytes of mockWritten.values()) expect(inspectJpegMetadata(bytes)).toBe("none");
  });

  it("strips XMP and IPTC too; what Android writes (only JFIF) stays the same", async () => {
    saveAsync
      .mockResolvedValueOnce(saved("file:///grande.jpg", 2048, 1536))
      .mockResolvedValueOnce(saved("file:///mini.jpg", 400, 300));
    mockBytes.set("file:///grande.jpg", jpegXmp()).set("file:///mini.jpg", jpegIptc());
    await preparePhoto(asset(4032, 3024));
    expect(mockWritten.get("file:///grande.jpg")).toEqual(jpegAndroid());
    expect(mockWritten.get("file:///mini.jpg")).toEqual(jpegAndroid());
  });

  it("fails, and writes nothing, when the encoded file cannot be read as a JPEG", async () => {
    saveAsync.mockResolvedValueOnce(saved("file:///grande.jpg", 2048, 1536));
    mockBytes.set("file:///grande.jpg", jpegIos().subarray(0, 40));
    await expect(preparePhoto(asset(4032, 3024))).rejects.toThrow("JPEG_UNREADABLE");
    expect(mockWritten.size).toBe(0);
  });
});
