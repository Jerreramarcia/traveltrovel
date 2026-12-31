import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { sessionStore } from "../../../lib/session";
import { installFakeApi, sessionFixture } from "../../../lib/testing";
import { SessionProvider } from "../../identidad";
import { BlurScreen, type BlurredPhoto } from "./BlurScreen";

jest.mock("../../../lib/api");
jest.mock("../../../lib/uploadFile");
// Dónde está el lienzo en la página: en jest no se puede medir.
// Con `hold`, la medida se queda pendiente, como en el móvil, hasta que el test la suelta.
const mockMeasure: { hold: boolean; waiting: (() => void)[] } = { hold: false, waiting: [] };
jest.mock("./measureOrigin", () => ({
  measureOrigin: (_view: unknown, done: (x: number, y: number) => void) => {
    const measured = () => {
      done(20, 120);
    };
    if (mockMeasure.hold) mockMeasure.waiting.push(measured);
    else measured();
  },
}));
// El disco falso no guarda imágenes de verdad: quitar metadatos se prueba en `preparePhoto`.
jest.mock("@app/shared", () => ({
  ...jest.requireActual<typeof import("@app/shared")>("@app/shared"),
  stripJpegMetadata: (bytes: Uint8Array) => bytes,
  inspectJpegMetadata: () => "none",
}));
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);
// Lo que haría el navegador: con cambios sin guardar, «volver» no sale y avisa a quien lo frena.
const mockPrevent: { leave: ((event: { repeat: () => void }) => void) | null } = { leave: null };
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true }),
  useFocusEffect: jest.fn(),
  usePreventRemove: (on: boolean, leave: (event: { repeat: () => void }) => void) => {
    mockPrevent.leave = on ? leave : null;
    return () => {
      mockPrevent.leave = null;
    };
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  installFakeApi({});
  await setNetwork({ online: true });
});

const ORIGIN = { x: 20, y: 120 };
const PHOTO = "f3000000-0000-4000-8000-000000000001";
const URL = `http://api.test/v1/viajes/x/fotos/${PHOTO}/image`;

const { File } = jest.requireMock<{ File: { prototype: { delete: () => void } } }>(
  "expo-file-system",
);
let removed: string[] = [];
beforeEach(() => {
  removed = [];
  jest.spyOn(File.prototype, "delete").mockImplementation(function (this: { uri: string }) {
    removed.push(this.uri);
  });
  jest
    .spyOn(File.prototype as unknown as { exists: boolean }, "exists", "get")
    .mockReturnValue(true);
});

const skia = jest.requireMock<{ __mock: { addCircle: jest.Mock } }>(
  "@shopify/react-native-skia",
).__mock;

async function show(ui: ReactElement) {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return await render(
    <QueryClientProvider client={client}>
      <SessionProvider>{ui}</SessionProvider>
    </QueryClientProvider>,
  );
}

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};

function blur(
  onBlurred: (file: BlurredPhoto) => Promise<string | null> = async () =>
    await Promise.resolve(null),
) {
  const onDone = jest.fn();
  const onBack = jest.fn();
  const ui = (
    <BlurScreen mediaId={PHOTO} url={URL} onBlurred={onBlurred} onDone={onDone} onBack={onBack} />
  );
  return { ui, onDone, onBack };
}

const touch = (x: number, y: number) => ({
  nativeEvent: { pageX: ORIGIN.x + x, pageY: ORIGIN.y + y },
});
const ready = async () => {
  const frame = await screen.findByTestId("blur-frame");
  await fireEvent(frame, "layout", { nativeEvent: { layout: { width: 400, height: 600 } } });
  return screen.getByTestId("blur-area");
};
const circles = () => screen.queryAllByTestId("blur-outline").length;
const release = () => fireEvent(screen.getByTestId("blur-area"), "responderRelease");

describe("BlurScreen", () => {
  it("paints the outline of a stroke only until the finger lifts, undoes it and previews", async () => {
    await show(blur().ui);
    const area = await ready();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await fireEvent(area, "responderGrant", touch(100, 100));
    expect(circles()).toBe(1);
    await release();
    expect(circles()).toBe(0);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
    await fireEvent(area, "responderGrant", touch(200, 100));
    await fireEvent(area, "responderMove", touch(228, 100));
    expect(circles()).toBeGreaterThan(1);
    await press("Vista previa");
    expect(circles()).toBe(0);
    await press("Seguir difuminando");
    await release();
    await press("Deshacer");
    await press("Deshacer");
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeDisabled();
  });

  it("«Ampliar» enlarges the photo, keeps the brush size on screen and paints on the right spot", async () => {
    skia.addCircle.mockClear();
    const { ui, onDone } = blur();
    await show(ui);
    const area = await ready();
    expect(area).toHaveStyle({ width: 400, height: 300 });
    await press("Ampliar");
    expect(screen.getByTestId("blur-area")).toHaveStyle({ width: 800, height: 600 });
    await fireEvent(screen.getByTestId("blur-area"), "responderGrant", touch(200, 200));
    expect(screen.getByTestId("blur-outline")).toHaveStyle({ width: 56, height: 56 });
    await release();
    await press("Guardar");
    await waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
    const painted = (skia.addCircle.mock.calls as number[][]).filter(
      (c) => Math.abs((c[2] ?? 0) - 71.68) < 0.01,
    );
    expect(painted[0]?.map((v) => Math.round(v * 100) / 100)).toEqual([512, 512, 71.68]);
  });

  it("zooms with a pinch, and «Reducir» goes back", async () => {
    await show(blur().ui);
    await ready();
    await act(() => {
      fireGestureHandler(getByGestureTestId("blur-pinch"), [
        { state: State.BEGAN, scale: 1 },
        { state: State.ACTIVE, scale: 1 },
        { scale: 3 },
        { state: State.END },
      ]);
    });
    expect(screen.getByTestId("blur-area")).toHaveStyle({ width: 1200, height: 900 });
    await press("Reducir");
    expect(screen.getByTestId("blur-area")).toHaveStyle({ width: 400, height: 300 });
  });

  it("«Guardar» shows that it is loading", async () => {
    await show(blur(() => new Promise<string | null>(() => {})).ui);
    await fireEvent(await ready(), "responderGrant", touch(100, 100));
    await press("Guardar");
    expect(await screen.findByTestId("button-loading")).toBeOnTheScreen();
  });

  it("going back with strokes asks before discarding them", async () => {
    const { ui, onBack } = blur();
    onBack.mockImplementation(() => {
      mockPrevent.leave?.({ repeat: jest.fn() });
    });
    await show(ui);
    await fireEvent(await ready(), "responderGrant", touch(100, 100));
    await release();
    await press("Volver");
    expect(screen.getByText("¿Descartar el difuminado?")).toBeOnTheScreen();
    await press("Seguir editando");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("turns touches and drags on the screen into circles in the photo's pixels", async () => {
    skia.addCircle.mockClear();
    const { ui, onDone } = blur();
    await show(ui);
    const area = await ready();
    await fireEvent(area, "responderGrant", touch(100, 100));
    await fireEvent(area, "responderMove", touch(128, 100));
    await press("Guardar");
    await waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
    // 400 puntos de ancho para una foto de 4032 px, que sale a 2048: cada punto son 5,12 px.
    // La pantalla dibuja los suyos (radio 28); los del fichero miden 28 × 5,12.
    const painted = (skia.addCircle.mock.calls as number[][]).filter((c) => (c[2] ?? 0) > 100);
    expect(painted[0]?.map((v) => Math.round(v * 100) / 100)).toEqual([512, 512, 143.36]);
    expect(painted.at(-1)?.map((v) => Math.round(v * 100) / 100)).toEqual([655.36, 512, 143.36]);
  });

  it("a second finger drops only the stroke being started, even before it is measured", async () => {
    skia.addCircle.mockClear();
    const { ui, onDone } = blur();
    await show(ui);
    const area = await ready();
    await fireEvent(area, "responderGrant", touch(100, 100));
    await release();
    mockMeasure.hold = true;
    await fireEvent(area, "responderGrant", touch(200, 200));
    await fireEvent(area, "responderMove", {
      nativeEvent: { ...touch(210, 200).nativeEvent, touches: [{}, {}] },
    });
    await fireEvent(area, "responderTerminate");
    mockMeasure.hold = false;
    await act(() => {
      for (const measured of mockMeasure.waiting.splice(0)) measured();
    });
    await press("Guardar");
    await waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
    const painted = (skia.addCircle.mock.calls as number[][]).filter((c) => (c[2] ?? 0) > 100);
    expect(new Set(painted.map((c) => Math.round(c[0] ?? 0)))).toEqual(new Set([512]));
  });

  it("says why «Guardar» is off until something is painted", async () => {
    await show(blur().ui);
    const area = await ready();
    const why = "Toca o arrastra sobre la foto para poder guardar.";
    expect(screen.getByText(why)).toBeOnTheScreen();
    await fireEvent(area, "responderGrant", touch(100, 100));
    expect(screen.queryByText(why)).toBeNull();
  });

  it("uses the chosen brush size", async () => {
    await show(blur().ui);
    const area = await ready();
    await fireEvent.press(screen.getByRole("radio", { name: "Grande" }));
    await fireEvent(area, "responderGrant", touch(100, 100));
    expect(screen.getByTestId("blur-outline")).toHaveStyle({ width: 88, height: 88 });
  });

  it("hands the photo without metadata to onBlurred, shows its error and, on retry, the same file", async () => {
    const onBlurred = jest
      .fn<Promise<string | null>, [BlurredPhoto]>()
      .mockResolvedValueOnce("No se ha podido guardar.")
      .mockResolvedValueOnce(null);
    const { ui, onDone } = blur(onBlurred);
    await show(ui);
    await fireEvent(await ready(), "responderGrant", touch(100, 100));
    await press("Guardar");
    expect(await screen.findByText("No se ha podido guardar.")).toBeOnTheScreen();
    expect(onDone).not.toHaveBeenCalled();
    const first = onBlurred.mock.calls[0]?.[0];
    expect(first).toMatchObject({
      image: { uri: "file:///reducida.jpg", width: expect.any(Number) as number },
      thumb: { uri: expect.any(String) as string },
    });
    await press("Guardar");
    await waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
    expect(onBlurred.mock.calls[1]?.[0]).toBe(first);
    // Ya entregada, lo que `preparePhoto` dejó en el móvil se borra.
    expect(removed).toContain("file:///reducida.jpg");
  });
});
