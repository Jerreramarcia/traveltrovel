import * as Location from "expo-location";
import { roundCoordinate } from "./today";

/**
 * Pide el permiso y la posición una sola vez (la usa «Elegir en el mapa»). `null` si la persona
 * no concede el permiso; si la lectura falla, lanza. Sale redondeada (ver `roundCoordinate`).
 */
export async function requestDeviceLocation(): Promise<{ lat: number; lng: number } | null> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return null;
  const { coords } = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return { lat: roundCoordinate(coords.latitude), lng: roundCoordinate(coords.longitude) };
}
