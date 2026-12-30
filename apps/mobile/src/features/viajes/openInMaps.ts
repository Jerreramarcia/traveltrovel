import { Linking, Platform } from "react-native";

/** Abre el sitio en la app de mapas del móvil: Apple Maps en iOS, la app que atienda `geo:` en Android. */
export async function openInMaps(place: { name: string; lat: number; lng: number }) {
  const point = `${String(place.lat)},${String(place.lng)}`;
  const name = encodeURIComponent(place.name);
  await Linking.openURL(
    Platform.OS === "ios"
      ? `https://maps.apple.com/?ll=${point}&q=${name}`
      : `geo:${point}?q=${point}(${name})`,
  );
}

type Point = { lat: number; lng: number };

// Modo de la ruta en Apple Maps (`dirflg`): `r` es transporte público.
const appleMode = { transit: "r" } as const;

/**
 * Abre la ruta de `from` a `to` en la app de mapas: Apple Maps en iOS y Google Maps en Android y en
 * la web. Solo transporte público: la ruta dentro de la app es de la fase 7.
 */
export async function openDirections(from: Point, to: Point, mode: "transit") {
  const point = ({ lat, lng }: Point) => `${String(lat)},${String(lng)}`;
  await Linking.openURL(
    Platform.OS === "ios"
      ? `maps://?saddr=${point(from)}&daddr=${point(to)}&dirflg=${appleMode[mode]}`
      : `https://www.google.com/maps/dir/?api=1&origin=${point(from)}&destination=${point(to)}&travelmode=${mode}`,
  );
}
