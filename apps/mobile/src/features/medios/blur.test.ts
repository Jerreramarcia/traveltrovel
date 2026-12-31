import { stripJpegMetadata } from "@app/shared";
import { File } from "expo-file-system";
import { loadBlurSource, renderBlurred } from "./blur";
import { blurSize, circlesAlong } from "./blurShapes";

jest.mock("@app/shared", () => ({
  ...jest.requireActual<typeof import("@app/shared")>("@app/shared"),
  stripJpegMetadata: jest.fn((bytes: Uint8Array) => bytes),
  inspectJpegMetadata: jest.fn(() => "none"),
}));

type Mock = { addCircle: jest.Mock; MakeOffscreen: jest.Mock; clipPath: jest.Mock };
const skia = jest.requireMock<{ __mock: Mock }>("@shopify/react-native-skia").__mock;

describe("loadBlurSource", () => {
  it("a photo already on the phone (from the gallery, without metadata) is copied, not downloaded", async () => {
    new File("file:///cache/preparada.jpg").create();
    const source = await loadBlurSource("perfil", "f1", "file:///cache/preparada.jpg");
    expect(File.downloadFileAsync).not.toHaveBeenCalled();
    expect(source.uri).toBe("file:///cache/blur-source-f1.jpg");
    expect(new File(source.uri).exists).toBe(true);
  });
});

describe("renderBlurred", () => {
  it("draws at the photo's size, capped at 2048 px, with the circles scaled to it", async () => {
    const uri = await renderBlurred("file:///cache/foto.jpg", [{ x: 2016, y: 1008, radius: 252 }]);
    expect(skia.MakeOffscreen).toHaveBeenCalledWith(2048, 1536);
    const scale = 2048 / 4032;
    expect(skia.addCircle).toHaveBeenCalledWith(2016 * scale, 1008 * scale, 252 * scale);
    expect(skia.clipPath).toHaveBeenCalled();
    expect(uri).toMatch(/^file:\/\/\/cache\/blurred-.+\.jpg$/);
    // Sin metadatos, con el mismo recorrido que las fotos de la fase 5.
    expect(stripJpegMetadata).toHaveBeenCalled();
  });

  it("never enlarges a small photo", () => {
    expect(blurSize(800, 600)).toEqual({ width: 800, height: 600, scale: 1 });
  });

  it("fills the gaps of a fast drag", () => {
    const circles = circlesAlong({ x: 0, y: 0, radius: 20 }, { x: 40, y: 0 });
    expect(circles.map((c) => c.x)).toEqual([10, 20, 30, 40]);
  });
});
