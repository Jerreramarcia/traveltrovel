// Fábrica de `jest.mock("@shopify/react-native-skia", ...)`: no pinta nada y apunta lo que se le
// pide, para comprobar a qué tamaño y con qué círculos se difumina.

export function skiaMock() {
  const addCircle = jest.fn();
  const drawImageRect = jest.fn();
  const clipPath = jest.fn();
  const encodeToBytes = jest.fn(() => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
  const canvas = { drawImageRect, clipPath, save: jest.fn(), restore: jest.fn() };
  const MakeOffscreen = jest.fn(() => ({
    getCanvas: () => canvas,
    flush: jest.fn(),
    dispose: jest.fn(),
    makeImageSnapshot: () => ({ encodeToBytes, dispose: jest.fn() }),
  }));
  const image = {
    width: jest.fn(() => 4032),
    height: jest.fn(() => 3024),
    dispose: jest.fn(),
  };
  const nothing = () => null;
  return {
    __esModule: true,
    Canvas: nothing,
    Group: nothing,
    Image: nothing,
    Blur: nothing,
    useImage: () => null,
    ClipOp: { Intersect: 1 },
    ImageFormat: { JPEG: 3 },
    TileMode: { Clamp: 0 },
    Skia: {
      Data: { fromBytes: jest.fn(() => ({})) },
      Image: { MakeImageFromEncoded: jest.fn(() => image) },
      Surface: { MakeOffscreen },
      XYWHRect: (x: number, y: number, width: number, height: number) => ({
        x,
        y,
        width,
        height,
      }),
      Paint: () => ({ setImageFilter: jest.fn() }),
      ImageFilter: { MakeBlur: jest.fn(() => ({})) },
      PathBuilder: { Make: () => ({ addCircle, build: () => ({}) }) },
    },
    __mock: { addCircle, drawImageRect, clipPath, MakeOffscreen, image },
  };
}
