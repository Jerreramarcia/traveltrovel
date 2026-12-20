import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";
import { roundCoordinate } from "./today";

export type Coordinates = { lat: number; lng: number };
type State = { status: "unknown" | "granted" | "denied"; coords: Coordinates | null };

/**
 * Ubicación del teléfono para «Hoy». Solo vive en memoria: no se guarda, no se registra y no va a
 * Sentry. Sale redondeada (ver `roundCoordinate`). El permiso solo se pide al llamar a `request`;
 * al montar solo se consulta, sin avisar a la persona, para recordar si ya lo concedió o lo negó.
 */
export function useDeviceLocation(): State & { request: () => Promise<void> } {
  const [state, setState] = useState<State>({ status: "unknown", coords: null });
  const alive = useRef(true);

  const locate = useCallback(async () => {
    const { coords } = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    if (alive.current) {
      setState({
        status: "granted",
        coords: { lat: roundCoordinate(coords.latitude), lng: roundCoordinate(coords.longitude) },
      });
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (permission.granted) await locate();
        else if (!permission.canAskAgain && alive.current)
          setState({ status: "denied", coords: null });
      } catch {
        // Sin ubicación: «Hoy» sigue con el traslado desde la parada anterior.
      }
    })();
    return () => {
      alive.current = false;
    };
  }, [locate]);

  const request = useCallback(async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        if (alive.current) setState({ status: "denied", coords: null });
        return;
      }
      await locate();
    } catch {
      if (alive.current) setState({ status: "denied", coords: null });
    }
  }, [locate]);

  return { ...state, request };
}
