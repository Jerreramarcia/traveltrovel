import * as ImagePicker from "expo-image-picker";
import { prepareReceipt } from "./receiptImage";

type Mock = { saveAsync: jest.Mock; context: { resize: jest.Mock } };
const { saveAsync, context } = jest.requireMock<{ __mock: Mock }>("expo-image-manipulator").__mock;

const asset = (width: number, height: number) =>
  ({ uri: "file:///foto.jpg", width, height }) as ImagePicker.ImagePickerAsset;
const saved = (base64: string) => ({ uri: "file:///r.jpg", width: 1, height: 1, base64 });

beforeEach(() => {
  jest.clearAllMocks();
  saveAsync.mockResolvedValue(saved("QUJD"));
});

describe("prepareReceipt", () => {
  it("shrinks a landscape photo to 1600 px wide and saves it as JPEG at 0,7 in base64", async () => {
    const result = await prepareReceipt(asset(4000, 3000));
    expect(context.resize).toHaveBeenCalledTimes(1);
    expect(context.resize).toHaveBeenCalledWith({ width: 1600 });
    expect(saveAsync).toHaveBeenCalledWith({ format: "jpeg", compress: 0.7, base64: true });
    expect(result).toEqual({ imageBase64: "QUJD", mimeType: "image/jpeg" });
  });

  it("shrinks a portrait photo to 1600 px tall", async () => {
    await prepareReceipt(asset(3000, 4000));
    expect(context.resize).toHaveBeenCalledWith({ height: 1600 });
  });

  it("does not enlarge a photo that is already smaller than 1600 px", async () => {
    await prepareReceipt(asset(1200, 800));
    expect(context.resize).not.toHaveBeenCalled();
    expect(saveAsync).toHaveBeenCalledTimes(1);
  });

  it("goes down to 1200 px when the base64 goes over 2.000.000 characters", async () => {
    saveAsync.mockResolvedValueOnce(saved("A".repeat(2_000_001)));
    const result = await prepareReceipt(asset(4000, 3000));
    expect(context.resize).toHaveBeenNthCalledWith(1, { width: 1600 });
    expect(context.resize).toHaveBeenNthCalledWith(2, { width: 1200 });
    expect(result?.imageBase64).toBe("QUJD");
  });

  it("keeps 2.000.000 characters as they are", async () => {
    saveAsync.mockResolvedValueOnce(saved("A".repeat(2_000_000)));
    const result = await prepareReceipt(asset(4000, 3000));
    expect(context.resize).toHaveBeenCalledTimes(1);
    expect(result?.imageBase64).toHaveLength(2_000_000);
  });

  it("gives null when it is still too big at 1200 px", async () => {
    saveAsync.mockResolvedValue(saved("A".repeat(2_000_001)));
    expect(await prepareReceipt(asset(4000, 3000))).toBeNull();
  });

  it("gives null when the image cannot be processed", async () => {
    saveAsync.mockRejectedValueOnce(new Error("sin memoria"));
    expect(await prepareReceipt(asset(4000, 3000))).toBeNull();
  });
});
