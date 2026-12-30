import { timeoutManager } from "@tanstack/react-query";

// Sustitutos de Jest para los módulos nativos que Expo Go trae pero que el entorno de pruebas no
// puede cargar (react-native-worklets pide su parte nativa al importarse).

type MockListProps = {
  data: unknown[];
  keyExtractor: (item: never, index: number) => string;
  renderItem: (info: {
    item: never;
    getIndex: () => number;
    drag: () => void;
    isActive: boolean;
  }) => React.ReactNode;
  onDragEnd?: (event: { data: unknown[]; from: number; to: number }) => void;
  ListFooterComponent?: React.ReactNode;
};

jest.mock("react-native-draggable-flatlist", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  // Los tests sueltan una parada con `fireEvent(getByTestId("draggable-list"), "dragEnd", { from, to, data })`.
  const DraggableFlatList = ({
    data,
    keyExtractor,
    renderItem,
    onDragEnd,
    ListFooterComponent,
  }: MockListProps) => (
    <View testID="draggable-list" {...({ onDragEnd } as object)}>
      {data.map((item, index) => (
        <View key={keyExtractor(item as never, index)}>
          {renderItem({
            item: item as never,
            getIndex: () => index,
            drag: jest.fn(),
            isActive: false,
          })}
        </View>
      ))}
      {ListFooterComponent}
    </View>
  );
  return { __esModule: true, default: DraggableFlatList };
});

// El mapa es una vista con `testID`: los tests leen `initialRegion` y disparan `regionChangeComplete`.
jest.mock("react-native-maps", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  const MapView = (props: object) => <View testID="map-view" {...props} />;
  return { __esModule: true, default: MapView };
});

jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(() =>
    Promise.resolve({ granted: false, canAskAgain: true }),
  ),
  requestForegroundPermissionsAsync: jest.fn(() =>
    Promise.resolve({ granted: false, canAskAgain: false }),
  ),
  getCurrentPositionAsync: jest.fn(() =>
    Promise.resolve({ coords: { latitude: 0, longitude: 0 } }),
  ),
}));

jest.mock("expo-clipboard", () => ({ getStringAsync: jest.fn(() => Promise.resolve("")) }));

// El selector de fotos y el reductor de imágenes son nativos: los tests mandan lo que devuelven.
jest.mock("expo-image-picker", () => ({
  VideoExportPreset: { H264_1280x720: 6 },
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: "compatible" },
  requestCameraPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  launchCameraAsync: jest.fn(() => Promise.resolve({ canceled: true, assets: null })),
  launchImageLibraryAsync: jest.fn(() => Promise.resolve({ canceled: true, assets: null })),
}));

// Skia y las miniaturas de vídeo son nativos: el lienzo no pinta nada y los tests de difuminar
// miran qué se le pide.
jest.mock("@shopify/react-native-skia", () =>
  jest.requireActual<typeof import("./src/lib/skiaMock")>("./src/lib/skiaMock").skiaMock(),
);
jest.mock("expo-video-thumbnails", () => ({
  getThumbnailAsync: jest.fn(() =>
    Promise.resolve({ uri: "file:///fotograma.jpg", width: 1280, height: 720 }),
  ),
}));

// `expo-image` es nativo: en las pruebas es la `Image` de React Native (los tests leen `source` y
// `testID`) con las dos funciones estáticas que borran sus cachés, que se espían.
jest.mock("expo-image", () => {
  const { Image: NativeImage } = jest.requireActual<typeof import("react-native")>("react-native");
  const clearDiskCache = jest.fn(() => Promise.resolve(true));
  const clearMemoryCache = jest.fn(() => Promise.resolve(true));
  const Image = Object.assign(
    ({ contentFit, ...props }: { contentFit?: "cover" | "contain" } & object) => (
      <NativeImage {...props} {...(contentFit === undefined ? {} : { resizeMode: contentFit })} />
    ),
    { clearDiskCache, clearMemoryCache },
  );
  return { Image, __mock: { clearDiskCache, clearMemoryCache } };
});

// Guardar en el carrete es nativo. Por defecto el permiso ya está dado y se guarda.
jest.mock("expo-media-library", () => ({
  Asset: { create: jest.fn(() => Promise.resolve({ id: "1" })) },
  getPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true, canAskAgain: true })),
}));

// Las animaciones (zoom del visor) son nativas: el sustituto de la propia librería.
jest.mock("react-native-reanimated", () =>
  jest
    .requireActual<typeof import("./src/lib/reanimatedMock")>("./src/lib/reanimatedMock")
    .reanimatedMock(),
);
// eslint-disable-next-line @typescript-eslint/no-require-imports
require("react-native-gesture-handler/jestSetup");

// Selector de documentos, brillo y lector de códigos de la Cartera: nativos. Por defecto no se
// elige nada, el brillo es 0,5 y ninguna imagen tiene código.
jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(() => Promise.resolve({ canceled: true, assets: null })),
}));
jest.mock("expo-brightness", () => ({
  getBrightnessAsync: jest.fn(() => Promise.resolve(0.5)),
  setBrightnessAsync: jest.fn(() => Promise.resolve()),
  restoreSystemBrightnessAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock("expo-camera", () => ({ scanFromURLAsync: jest.fn(() => Promise.resolve([])) }));

// `ImageManipulator.manipulate(uri).resize(…).renderAsync()` da una imagen que se guarda con
// `saveAsync`. Cada test cambia lo que devuelve `saveAsync` y mira las llamadas a `resize`.
jest.mock("expo-image-manipulator", () => {
  const saveAsync = jest.fn(() =>
    Promise.resolve({ uri: "file:///reducida.jpg", width: 1600, height: 1200, base64: "QUJD" }),
  );
  const context: { resize: jest.Mock; rotate: jest.Mock; renderAsync: jest.Mock } = {
    resize: jest.fn(() => context),
    rotate: jest.fn(() => context),
    renderAsync: jest.fn(() => Promise.resolve({ saveAsync })),
  };
  return {
    SaveFormat: { JPEG: "jpeg", PNG: "png", WEBP: "webp" },
    ImageManipulator: { manipulate: jest.fn(() => context) },
    __mock: { saveAsync, context },
  };
});

// Red, almacén clave-valor y disco del móvil: nativos. Por defecto hay wifi, el almacén está vacío
// y el disco también. Un test corta la red con `setNetwork` (features/sinconexion/testing.ts).
jest.mock("@react-native-community/netinfo", () =>
  jest.requireActual<typeof import("./src/lib/netInfoMock")>("./src/lib/netInfoMock").netInfoMock(),
);
jest.mock("expo-sqlite/kv-store", () =>
  jest.requireActual<typeof import("./src/lib/kvStoreMock")>("./src/lib/kvStoreMock").kvStoreMock(),
);
jest.mock("expo-file-system", () =>
  jest
    .requireActual<typeof import("./src/lib/fileSystemMock")>("./src/lib/fileSystemMock")
    .fileSystemMock(),
);

// TanStack Query programa un temporizador de limpieza de caché (gcTime, 5 min) por consulta, y
// cada test crea su QueryClient sin destruirlo. Esos temporizadores mantenían vivo el proceso de
// Jest ("Jest did not exit") y obligaban a usar `--forceExit`. Se desreferencian: el código real
// no cambia, solo el entorno de pruebas.
timeoutManager.setTimeoutProvider({
  setTimeout: (callback, delay) => {
    const id = setTimeout(callback, delay);
    (id as { unref?: () => void }).unref?.();
    return id;
  },
  clearTimeout: (id) => {
    clearTimeout(id);
  },
  setInterval: (callback, delay) => {
    const id = setInterval(callback, delay);
    (id as { unref?: () => void }).unref?.();
    return id;
  },
  clearInterval: (id) => {
    clearInterval(id);
  },
});
