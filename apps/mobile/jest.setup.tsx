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
