import { useLocalSearchParams } from "expo-router";
import { SearchScreen, searchFromParams } from "../src/features/planes";

// Pública: buscar planes no necesita cuenta. `?q=`, `?duracion=` y `?categoria=` abren la búsqueda hecha.
export default function SearchRoute() {
  const params = useLocalSearchParams<{ q?: string; duracion?: string; categoria?: string }>();
  return <SearchScreen initial={searchFromParams(params)} />;
}
