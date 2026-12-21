import { useCallback } from "react";
import type { Coordinates } from "./useDeviceLocation";

// Web (solo desarrollo y maqueta): permiso concedido y posición fija en Kioto.
const KYOTO: Coordinates = { lat: 35.0116, lng: 135.7681 };

export type { Coordinates };

export function useDeviceLocation() {
  const request = useCallback(() => Promise.resolve(), []);
  return { status: "granted" as const, coords: KYOTO, request };
}
