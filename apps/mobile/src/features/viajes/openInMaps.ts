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
