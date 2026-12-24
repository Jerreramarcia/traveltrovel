import { useLocalSearchParams } from "expo-router";
import { SavedScreen, savedTabFrom } from "../../src/features/guardados";

// Guardados: planes, lugares y listas. `?pestana=lugares|listas` abre esa pestaña.
export default function SavedRoute() {
  const { pestana } = useLocalSearchParams<{ pestana?: string }>();
  return <SavedScreen key={pestana ?? "planes"} initialTab={savedTabFrom(pestana)} />;
}
