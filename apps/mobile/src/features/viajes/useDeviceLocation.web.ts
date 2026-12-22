import { useCallback } from "react";
import { maquetaLocationDenied } from "../../lib/maquetaLocation";
import type { Coordinates } from "./useDeviceLocation";

// Web (solo desarrollo y maqueta): permiso concedido y posición fija en Kioto; con
// `?ubicacion=denegada` en la maqueta, permiso negado.
const KYOTO: Coordinates = { lat: 35.0116, lng: 135.7681 };

export type { Coordinates };

export function useDeviceLocation() {
  const request = useCallback(() => Promise.resolve(), []);
  if (maquetaLocationDenied()) return { status: "denied" as const, coords: null, request };
  return { status: "granted" as const, coords: KYOTO, request };
}
