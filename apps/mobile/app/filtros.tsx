import { useLocalSearchParams } from "expo-router";
import { FiltersScreen, searchFromParams } from "../src/features/planes";

// Pública: los filtros de Buscar no necesitan cuenta. `?duracion=`, `?categoria=`, `?probado=si` y
// `?valoracion=4.5` los abren elegidos.
export default function FiltersRoute() {
  const params = useLocalSearchParams<{
    duracion?: string;
    categoria?: string;
    probado?: string;
    valoracion?: string;
  }>();
  return <FiltersScreen initial={searchFromParams(params)} />;
}
