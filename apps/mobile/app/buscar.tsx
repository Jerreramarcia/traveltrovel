import { useLocalSearchParams } from "expo-router";
import { SearchScreen, searchFromParams } from "../src/features/planes";

// Pública: buscar planes no necesita cuenta. `?q=`, `?duracion=`, `?categoria=`, `?probado=si`,
// `?valoracion=4.5` y `?orden=mejor-valorados` abren la búsqueda hecha.
export default function SearchRoute() {
  const params = useLocalSearchParams<{
    q?: string;
    duracion?: string;
    categoria?: string;
    probado?: string;
    valoracion?: string;
    orden?: string;
  }>();
  return <SearchScreen initial={searchFromParams(params)} />;
}
