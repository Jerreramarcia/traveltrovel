import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

/**
 * Estado de «deslizar para recargar»: `refreshing` vale `true` mientras dura la recarga de todas
 * las consultas. Se usa `allSettled`, así que un fallo no deja el indicador atascado.
 */
export function usePullToRefresh(refetchers: (() => Promise<unknown>)[]): {
  refreshing: boolean;
  onRefresh: () => void;
} {
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(refetchers);
  latest.current = refetchers;
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void Promise.allSettled(latest.current.map((refetch) => refetch())).then(() => {
      setRefreshing(false);
    });
  }, []);
  return { refreshing, onRefresh };
}

/**
 * Vuelve a pedir los datos cada vez que la pantalla recupera el foco (al volver de otra pantalla
 * de la pila). No pide en el primer foco: la consulta acaba de cargar.
 */
export function useRefetchOnFocus(refetch: () => unknown): void {
  const latest = useRef(refetch);
  latest.current = refetch;
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      void latest.current();
    }, []),
  );
}
