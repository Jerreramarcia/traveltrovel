import { useLocalSearchParams } from "expo-router";
import { FiltersScreen, searchFromParams } from "../src/features/planes";

// Pública: los filtros de Buscar no necesitan cuenta. `?duracion=` y `?categoria=` los abren elegidos.
export default function FiltersRoute() {
  const params = useLocalSearchParams<{ duracion?: string; categoria?: string }>();
  return <FiltersScreen initial={searchFromParams(params)} />;
}
