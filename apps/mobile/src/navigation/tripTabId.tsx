import { useLocalSearchParams } from "expo-router";
import { createContext, type ReactNode, use } from "react";

// Una pestaña del viaje que no es la de entrada no hereda el `tripId` de la URL la primera vez
// que se abre: `useLocalSearchParams` le da `undefined` y la API recibía `{tripId}` literal.
// El layout de `(pestanas)` sí lo tiene, así que lo reparte a sus pestañas por contexto.
const TripTabIdContext = createContext<string | undefined>(undefined);

export function TripTabIdProvider({
  tripId,
  children,
}: {
  tripId: string | undefined;
  children: ReactNode;
}) {
  return <TripTabIdContext value={tripId}>{children}</TripTabIdContext>;
}

/** El `tripId` de una pestaña del viaje: el del layout y, si no lo hay, el de la propia ruta. */
export function useTripTabId(): string {
  const fromLayout = use(TripTabIdContext);
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return fromLayout ?? tripId;
}
